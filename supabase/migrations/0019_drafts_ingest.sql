-- Drafts-only ingest for the weekly cloud routine.
--
-- The routine must not hold the service role key. It holds a token instead, and
-- the only thing that token buys is these two functions, callable with the anon
-- key: insert new DRAFT posts, and read a thin view of the plan. Nothing here
-- updates or deletes a post, approves one, or reads a caption back.
--
-- The token is 32 random bytes (base64url). Only its sha256 is stored, in
-- jobhunt.secrets under `drafts_ingest` as {"sha256": "<hex>"}. Rotate with
-- scripts/drafts-token.mjs. The hash uses the built-in pg_catalog.sha256, so no
-- extension (pgcrypto) is needed.
--
-- The anon key is public, so anyone can call the RPCs. Calls with a wrong token are
-- logged separately (authed = false, at most 200 a day) and never count against the
-- real routine's 20 calls a day, so a stranger cannot lock the routine out.
--
-- The functions return jsonb instead of raising, so the ingest_log row for a
-- rejected call is committed rather than rolled back with the error.

create table if not exists jobhunt.ingest_log (
  id    bigint generated always as identity primary key,
  at    timestamptz not null default now(),
  kind  text not null check (kind in ('ingest', 'plan')),
  ok    boolean not null default false,
  count int not null default 0,             -- posts inserted; never the token
  authed boolean not null default false     -- false: the token did not match
);
create index if not exists ingest_log_at_idx on jobhunt.ingest_log (at desc);
alter table jobhunt.ingest_log enable row level security;
alter table jobhunt.ingest_log force row level security;
revoke all on jobhunt.ingest_log from public, anon, authenticated;
grant all on jobhunt.ingest_log to service_role;

-- anon needs schema USAGE to execute a function in it. It still has no table grants.
grant usage on schema jobhunt to anon;

-- Validate one post. Returns null when fine, else {at, rule}. Internal helper.
create or replace function jobhunt.ingest_check_post(p jsonb, i int, today date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  k text;
  pre text := 'posts[' || i || ']';
  fmt text;
  d date;
  v jsonb;
  s jsonb;
  cap jsonb;
  allowed text[] := array['post_date','format','pillar','title','size','card','slides','caption','alt_text','sources'];
  card_types text[] := array['grid','compare','table','map','dashboard','skills','flow','stat','split','stack','ticket'];
  sizes text[] := array['4x5','1x1','tall','poster'];
begin
  if jsonb_typeof(p) is distinct from 'object' then
    return jsonb_build_object('at', pre, 'rule', 'not_object');
  end if;

  for k in select jsonb_object_keys(p) loop
    if k = 'id' then
      return jsonb_build_object('at', pre || '.id', 'rule', 'client_id');
    elsif not (k = any (allowed)) then
      return jsonb_build_object('at', pre || '.' || k, 'rule', 'unknown_key');
    end if;
  end loop;

  -- post_date: tomorrow .. today+21, Mon-Fri
  if jsonb_typeof(p->'post_date') is distinct from 'string'
     or (p->>'post_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    return jsonb_build_object('at', pre || '.post_date', 'rule', 'date_format');
  end if;
  begin
    d := (p->>'post_date')::date;
  exception when others then
    return jsonb_build_object('at', pre || '.post_date', 'rule', 'date_format');
  end;
  if d < today + 1 or d > today + 21 then
    return jsonb_build_object('at', pre || '.post_date', 'rule', 'date_range');
  end if;
  if extract(isodow from d) not between 1 and 5 then
    return jsonb_build_object('at', pre || '.post_date', 'rule', 'weekday');
  end if;

  fmt := p->>'format';
  if jsonb_typeof(p->'format') is distinct from 'string' or fmt not in ('card','deck','text') then
    return jsonb_build_object('at', pre || '.format', 'rule', 'format');
  end if;

  if jsonb_typeof(p->'pillar') is distinct from 'string'
     or char_length(p->>'pillar') not between 1 and 40 then
    return jsonb_build_object('at', pre || '.pillar', 'rule', 'length_1_40');
  end if;
  if jsonb_typeof(p->'title') is distinct from 'string'
     or char_length(p->>'title') not between 1 and 120 then
    return jsonb_build_object('at', pre || '.title', 'rule', 'length_1_120');
  end if;

  if p ? 'alt_text' and jsonb_typeof(p->'alt_text') <> 'null' then
    if jsonb_typeof(p->'alt_text') <> 'string' or char_length(p->>'alt_text') > 1000 then
      return jsonb_build_object('at', pre || '.alt_text', 'rule', 'length_max_1000');
    end if;
  end if;

  -- size: required for card and deck, optional for text
  if fmt <> 'text' or (p ? 'size' and jsonb_typeof(p->'size') <> 'null') then
    if jsonb_typeof(p->'size') is distinct from 'string' or not ((p->>'size') = any (sizes)) then
      return jsonb_build_object('at', pre || '.size', 'rule', 'size');
    end if;
  end if;

  -- card
  v := p->'card';
  if fmt = 'card' then
    if jsonb_typeof(v) is distinct from 'object' then
      return jsonb_build_object('at', pre || '.card', 'rule', 'card_required');
    end if;
    if jsonb_typeof(v->'type') is distinct from 'string' or not ((v->>'type') = any (card_types)) then
      return jsonb_build_object('at', pre || '.card.type', 'rule', 'card_type');
    end if;
    if octet_length(v::text) > 8192 then
      return jsonb_build_object('at', pre || '.card', 'rule', 'card_max_8kb');
    end if;
    -- poster.mjs escapes every text field, but a few values reach the page raw:
    -- color and span go into style attributes, columns into a grid template, and an
    -- https icon is fetched by the renderer. Reject those shapes here.
    if jsonb_path_exists(v, '$.**.color') or jsonb_path_exists(v, '$.**.span') then
      return jsonb_build_object('at', pre || '.card', 'rule', 'card_raw_style_key');
    end if;
    if jsonb_path_exists(v, '$.columns ? (@.type() == "string")')
       or jsonb_path_exists(v, '$.columns ? (@.type() == "number" && (@ < 1 || @ > 6))') then
      return jsonb_build_object('at', pre || '.card.columns', 'rule', 'card_columns');
    end if;
    if jsonb_path_exists(v, '$.** ? (@.type() == "string" && @ like_regex "^[[:space:]]*(https?:|//|data:)" flag "i")') then
      return jsonb_build_object('at', pre || '.card', 'rule', 'card_no_urls');
    end if;
  elsif v is not null and jsonb_typeof(v) <> 'null' then
    return jsonb_build_object('at', pre || '.card', 'rule', 'card_only_for_card');
  end if;

  -- slides
  v := p->'slides';
  if fmt = 'deck' then
    if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v) not between 2 and 12 then
      return jsonb_build_object('at', pre || '.slides', 'rule', 'slides_2_12');
    end if;
    for s in select value from jsonb_array_elements(v) loop
      if jsonb_typeof(s) <> 'object' or octet_length(s::text) > 4096 then
        return jsonb_build_object('at', pre || '.slides', 'rule', 'slide_object_max_4kb');
      end if;
      if jsonb_path_exists(s, '$.** ? (@.type() == "string" && @ like_regex "^[[:space:]]*(https?:|//|data:)" flag "i")')
         or jsonb_path_exists(s, '$.**.color') then
        return jsonb_build_object('at', pre || '.slides', 'rule', 'slide_no_urls');
      end if;
    end loop;
  elsif v is not null and jsonb_typeof(v) <> 'null' then
    return jsonb_build_object('at', pre || '.slides', 'rule', 'slides_only_for_deck');
  end if;

  -- caption {hook, body, cta, hashtags[]}
  cap := p->'caption';
  if jsonb_typeof(cap) is distinct from 'object' then
    return jsonb_build_object('at', pre || '.caption', 'rule', 'caption_required');
  end if;
  for k in select jsonb_object_keys(cap) loop
    if not (k = any (array['hook','body','cta','hashtags'])) then
      return jsonb_build_object('at', pre || '.caption.' || k, 'rule', 'unknown_key');
    end if;
  end loop;
  if jsonb_typeof(cap->'hook') is distinct from 'string' or char_length(cap->>'hook') not between 1 and 300 then
    return jsonb_build_object('at', pre || '.caption.hook', 'rule', 'length_1_300');
  end if;
  if jsonb_typeof(cap->'body') is distinct from 'string' or char_length(cap->>'body') not between 1 and 2500 then
    return jsonb_build_object('at', pre || '.caption.body', 'rule', 'length_1_2500');
  end if;
  if cap ? 'cta' and jsonb_typeof(cap->'cta') <> 'null'
     and (jsonb_typeof(cap->'cta') <> 'string' or char_length(cap->>'cta') > 300) then
    return jsonb_build_object('at', pre || '.caption.cta', 'rule', 'length_max_300');
  end if;
  if cap ? 'hashtags' and jsonb_typeof(cap->'hashtags') <> 'null' then
    if jsonb_typeof(cap->'hashtags') <> 'array' or jsonb_array_length(cap->'hashtags') > 5 then
      return jsonb_build_object('at', pre || '.caption.hashtags', 'rule', 'hashtags_max_5');
    end if;
    for s in select value from jsonb_array_elements(cap->'hashtags') loop
      if jsonb_typeof(s) <> 'string' or (s #>> '{}') !~ '^#?\w{1,40}$' then
        return jsonb_build_object('at', pre || '.caption.hashtags', 'rule', 'hashtag_format');
      end if;
    end loop;
  end if;
  if char_length(cap::text) > 3000 then
    return jsonb_build_object('at', pre || '.caption', 'rule', 'caption_max_3000');
  end if;

  -- sources: array of https URL strings
  if p ? 'sources' and jsonb_typeof(p->'sources') <> 'null' then
    if jsonb_typeof(p->'sources') <> 'array' or jsonb_array_length(p->'sources') > 8 then
      return jsonb_build_object('at', pre || '.sources', 'rule', 'sources_max_8');
    end if;
    for s in select value from jsonb_array_elements(p->'sources') loop
      if jsonb_typeof(s) <> 'string' or (s #>> '{}') !~ '^https://[^\s]+$'
         or char_length(s #>> '{}') > 500 then
        return jsonb_build_object('at', pre || '.sources', 'rule', 'source_url');
      end if;
    end loop;
  end if;

  return null;
end;
$$;
revoke all on function jobhunt.ingest_check_post(jsonb, int, date) from public, anon, authenticated;

-- Token check, abuse caps and the log row, shared by both RPCs. Returns
-- {ok:false, code:'auth'|'cap'} or {ok:true, log_id}. Internal helper.
create or replace function jobhunt.ingest_gate(p_kind text, p_token text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  stored text;
  good boolean;
  lid bigint;
begin
  select value->>'sha256' into stored from jobhunt.secrets where key = 'drafts_ingest';
  good := p_token is not null and stored is not null
          and stored = encode(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8')), 'hex');
  if not good then
    -- Logged so abuse is visible, but bounded so a flood cannot grow the table.
    if (select count(*) from jobhunt.ingest_log
         where not authed and at > now() - interval '1 day') < 200 then
      insert into jobhunt.ingest_log (kind, ok, authed) values (p_kind, false, false);
    end if;
    return jsonb_build_object('ok', false, 'code', 'auth');
  end if;
  -- 20 calls a day for the real token. Over the cap nothing more is logged.
  if (select count(*) from jobhunt.ingest_log
       where authed and at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'code', 'cap');
  end if;
  insert into jobhunt.ingest_log (kind, authed) values (p_kind, true) returning id into lid;
  return jsonb_build_object('ok', true, 'log_id', lid);
end;
$$;
revoke all on function jobhunt.ingest_gate(text, text) from public, anon, authenticated;

create or replace function jobhunt.ingest_drafts(p_token text, p_posts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
  gate jsonb;
  log_id bigint;
  n int;
  i int := 0;
  p jsonb;
  err jsonb;
  d date;
  seen date[] := '{}';
  owner_id uuid;
  next_n bigint;
  new_id text;
  created jsonb := '[]'::jsonb;
begin
  gate := jobhunt.ingest_gate('ingest', p_token);
  if not (gate->>'ok')::boolean then
    return gate;
  end if;
  log_id := (gate->>'log_id')::bigint;

  if jsonb_typeof(p_posts) is distinct from 'array' or jsonb_array_length(p_posts) = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'at', 'posts', 'rule', 'array_required');
  end if;
  n := jsonb_array_length(p_posts);
  if n > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'at', 'posts', 'rule', 'max_10_per_call');
  end if;
  for p in select value from jsonb_array_elements(p_posts) loop
    err := jobhunt.ingest_check_post(p, i, today);
    if err is not null then
      return jsonb_build_object('ok', false, 'code', 'invalid') || err;
    end if;
    d := (p->>'post_date')::date;
    if d = any (seen) then
      return jsonb_build_object('ok', false, 'code', 'invalid',
        'at', 'posts[' || i || '].post_date', 'rule', 'duplicate_in_batch');
    end if;
    seen := seen || d;
    i := i + 1;
  end loop;

  select user_id into owner_id from jobhunt.allowed_user where is_primary;
  if owner_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'at', 'owner', 'rule', 'no_primary_owner');
  end if;

  perform pg_advisory_xact_lock(hashtext('jobhunt.posts.id'));

  -- 15 inserted per rolling 7 days. Checked under the lock, so two concurrent
  -- calls cannot both pass; the winner's ok row is committed before the next call reads.
  if (select coalesce(sum(count), 0) from jobhunt.ingest_log
       where kind = 'ingest' and ok and at > now() - interval '7 days') + n > 15 then
    return jsonb_build_object('ok', false, 'code', 'cap');
  end if;

  -- A date is taken by any row that is not skipped.
  select post_date into d from jobhunt.posts
   where post_date = any (seen) and status <> 'skipped' limit 1;
  if d is not null then
    return jsonb_build_object('ok', false, 'code', 'date_taken', 'post_date', d);
  end if;

  select coalesce(max(substring(id from 3)::bigint), 0) + 1 into next_n
    from jobhunt.posts where id ~ '^p_\d+$';

  for p in select value from jsonb_array_elements(p_posts) loop
    -- lpad would truncate past 4 digits, so widen it to the number's own length.
    new_id := 'p_' || lpad(next_n::text, greatest(4, length(next_n::text)), '0');
    next_n := next_n + 1;
    insert into jobhunt.posts
      (id, owner, post_date, format, pillar, title, size, card, slides, caption, alt_text, sources,
       status, as_document, created_at)
    values
      (new_id, owner_id, (p->>'post_date')::date, p->>'format', p->>'pillar', p->>'title', p->>'size',
       case when jsonb_typeof(p->'card') = 'object' then p->'card' end,
       case when jsonb_typeof(p->'slides') = 'array' then p->'slides' end,
       p->'caption', p->>'alt_text',
       case when jsonb_typeof(p->'sources') = 'array' then p->'sources' end,
       'draft', false, now());
    created := created || jsonb_build_object('id', new_id, 'post_date', p->>'post_date');
  end loop;

  update jobhunt.ingest_log set ok = true, count = n where id = log_id;
  return jsonb_build_object('ok', true, 'created', created);
end;
$$;

create or replace function jobhunt.plan_view(p_token text, p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Berlin')::date;
  gate jsonb;
  log_id bigint;
  posts jsonb;
  recent jsonb;
begin
  gate := jobhunt.ingest_gate('plan', p_token);
  if not (gate->>'ok')::boolean then
    return gate;
  end if;
  log_id := (gate->>'log_id')::bigint;

  if p_from is null or p_to is null or p_from < today - 7 or p_to > today + 21
     or p_to < p_from or p_to - p_from > 35 then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'at', 'from,to', 'rule', 'window');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'post_date', post_date, 'pillar', pillar, 'title', title,
           'status', status, 'card_type', card->>'type') order by post_date, id), '[]'::jsonb)
    into posts
    from jobhunt.posts where post_date between p_from and p_to;

  select coalesce(jsonb_agg(jsonb_build_object(
           'post_date', post_date, 'pillar', pillar, 'title', title) order by post_date desc), '[]'::jsonb)
    into recent
    from (select post_date, pillar, title from jobhunt.posts
           where status = 'published' order by post_date desc limit 30) r;

  update jobhunt.ingest_log set ok = true where id = log_id;
  return jsonb_build_object('ok', true, 'posts', posts, 'recent', recent);
end;
$$;

-- anon only: not authenticated (the console never calls these), not public.
revoke all on function jobhunt.ingest_drafts(text, jsonb) from public, authenticated;
revoke all on function jobhunt.plan_view(text, date, date) from public, authenticated;
grant execute on function jobhunt.ingest_drafts(text, jsonb) to anon;
grant execute on function jobhunt.plan_view(text, date, date) to anon;

notify pgrst, 'reload schema';
