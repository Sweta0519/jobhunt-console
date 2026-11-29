// Drafts ingest: the route's request/response mapping against a stubbed RPC, the
// proxy's public path, and the Friday "next week is short" notification.
// The SQL itself is exercised by scripts/drafts-ingest-selftest.mjs on a scratch DB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { handlePost, handleGet, bearer, mapResult, makeRpc } from '../app/lib/drafts-ingest.mjs';
import { draftsMissing } from './lib/drafts-check.mjs';
import { startStub } from './lib/resume/fixtures/stub-db.mjs';
import { upsert } from './lib/db.mjs';

const TOKEN = 'A'.repeat(43);
const AUTH = `Bearer ${TOKEN}`;
const stubRpc = (status, json) => {
  const calls = [];
  const fn = async (name, args) => { calls.push({ name, args }); return { status, json }; };
  fn.calls = calls;
  return fn;
};

test('route: missing or malformed bearer is 401 and never reaches the database', async () => {
  const rpc = stubRpc(200, { ok: true, created: [] });
  assert.deepEqual(await handlePost({ authorization: null, raw: '{}' }, rpc), { status: 401, body: {} });
  assert.deepEqual(await handlePost({ authorization: 'Basic abc', raw: '{}' }, rpc), { status: 401, body: {} });
  assert.deepEqual(await handleGet({ authorization: 'Bearer short', from: '2026-12-01', to: '2026-12-08' }, rpc), { status: 401, body: {} });
  assert.equal(rpc.calls.length, 0);
  assert.equal(bearer(AUTH), TOKEN);
});

test('route: database verdicts map to 201 / 400 / 401 / 409 / 429', async () => {
  const post = (json) => handlePost({ authorization: AUTH, raw: JSON.stringify({ posts: [{}] }) }, stubRpc(200, json));
  assert.deepEqual(await post({ ok: true, created: [{ id: 'p_0099', post_date: '2026-12-01' }] }), { status: 201, body: { created: [{ id: 'p_0099', post_date: '2026-12-01' }] } });
  assert.deepEqual(await post({ ok: false, code: 'invalid', at: 'posts[0].card.type', rule: 'card_type' }), { status: 400, body: { error: 'invalid', at: 'posts[0].card.type', rule: 'card_type' } });
  assert.deepEqual(await post({ ok: false, code: 'auth' }), { status: 401, body: {} });
  assert.deepEqual(await post({ ok: false, code: 'date_taken', post_date: '2026-12-02' }), { status: 409, body: { error: 'date_taken', post_date: '2026-12-02' } });
  assert.deepEqual(await post({ ok: false, code: 'cap' }), { status: 429, body: { error: 'cap' } });
  assert.equal(mapResult({ ok: false, code: 'surprise' }).status, 502);
});

test('route: bad body is 400, oversized body is 413, upstream failure is 502 without the token', async () => {
  const rpc = stubRpc(200, { ok: true, created: [] });
  assert.equal((await handlePost({ authorization: AUTH, raw: 'not json' }, rpc)).status, 400);
  assert.equal((await handlePost({ authorization: AUTH, raw: '{"posts":"x"}' }, rpc)).status, 400);
  assert.equal((await handlePost({ authorization: AUTH, raw: JSON.stringify({ posts: ['x'.repeat(70_000)] }) }, rpc)).status, 413);
  assert.equal(rpc.calls.length, 0);
  const down = await handlePost({ authorization: AUTH, raw: '{"posts":[]}' }, stubRpc(500, null));
  assert.equal(down.status, 502);
  assert.ok(!JSON.stringify(down).includes(TOKEN));
});

test('route: GET validates the dates and returns the thin view', async () => {
  const bad = await handleGet({ authorization: AUTH, from: 'x', to: '2026-12-08' }, stubRpc(200, {}));
  assert.equal(bad.status, 400);
  const rpc = stubRpc(200, { ok: true, posts: [{ id: 'p_1' }], recent: [] });
  assert.deepEqual(await handleGet({ authorization: AUTH, from: '2026-12-01', to: '2026-12-08' }, rpc), { status: 200, body: { posts: [{ id: 'p_1' }], recent: [] } });
  assert.deepEqual(rpc.calls[0], { name: 'plan_view', args: { p_token: TOKEN, p_from: '2026-12-01', p_to: '2026-12-08' } });
});

test('route: GET with an impossible calendar date is 400, not 502', async () => {
  const rpc = stubRpc(200, {});
  assert.equal((await handleGet({ authorization: AUTH, from: '2026-13-45', to: '2026-12-08' }, rpc)).status, 400);
  assert.equal((await handleGet({ authorization: AUTH, from: '2026-02-30', to: '2026-12-08' }, rpc)).status, 400);
  assert.equal(rpc.calls.length, 0);
});

test('route and proxy: 413 before reading the body, exact-or-subpath PUBLIC matching', () => {
  const route = readFileSync(fileURLToPath(new URL('../app/api/drafts/route.ts', import.meta.url)), 'utf8');
  assert.match(route, /content-length[\s\S]*MAX_BODY_BYTES[\s\S]*request\.text\(\)/);
  const proxy = readFileSync(fileURLToPath(new URL('../proxy.ts', import.meta.url)), 'utf8');
  assert.match(proxy, /path === p \|\| path\.startsWith\(p \+ '\/'\)/);
});

test('makeRpc sends the anon key and the jobhunt profile', async () => {
  let seen;
  const f = async (u, init) => { seen = { u, init }; return { status: 200, json: async () => ({ ok: true }) }; };
  const out = await makeRpc('https://x.supabase.co/', 'anon-key', f)('ingest_drafts', { p_token: TOKEN, p_posts: [] });
  assert.equal(seen.u, 'https://x.supabase.co/rest/v1/rpc/ingest_drafts');
  assert.equal(seen.init.headers.apikey, 'anon-key');
  assert.equal(seen.init.headers['Content-Profile'], 'jobhunt');
  assert.equal(out.status, 200);
});

test('proxy: /api/drafts is public, and the service role key is nowhere in the route', () => {
  const proxy = readFileSync(fileURLToPath(new URL('../proxy.ts', import.meta.url)), 'utf8');
  assert.match(proxy, /const PUBLIC = \[[^\]]*'\/api\/drafts'/);
  for (const f of ['../app/api/drafts/route.ts', '../app/lib/drafts-ingest.mjs']) {
    assert.ok(!/SERVICE_ROLE/i.test(readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8')), f);
  }
});

// 2026-11-27 is a Friday, 2026-11-26 a Thursday.
const at = (iso) => new Date(`${iso}T09:00:00Z`);
function check(now, dates, ingests = []) {
  const posts = dates.map((d, i) => ({ id: `p_${i}`, post_date: d }));
  return draftsMissing({ now, owner: 'o1', selectPosts: async () => posts, selectIngest: async () => ingests });
}
const four = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];

test('notify: Friday with 4 drafts raises drafts_missing, saying whether the routine ran', async () => {
  const n = await check(at('2026-11-27'), four);
  assert.equal(n.kind, 'drafts_missing');
  assert.equal(n.severity, 'action');
  assert.equal(n.dedupe_key, 'drafts:2026-11-30:4');
  assert.match(n.body, /has not sent drafts this week/);
  const ran = await check(at('2026-11-27'), four, [{ at: '2026-11-24T05:00:00Z' }]);
  assert.match(ran.body, /sent drafts this week/);
});

test('notify: Thursday raises nothing, 5 drafts raise nothing', async () => {
  assert.equal(await check(at('2026-11-26'), four), null);
  assert.equal(await check(at('2026-11-27'), [...four, '2026-12-04']), null);
});

test('notify: the weekday is read in Berlin time', async () => {
  // Berlin is UTC+1 in November: 23:30Z Friday is already Saturday 00:30 there, 22:30Z is Friday 23:30.
  assert.equal(await check(new Date('2026-11-27T23:30:00Z'), four), null);
  assert.equal((await check(new Date('2026-11-27T22:30:00Z'), four))?.dedupe_key, 'drafts:2026-11-30:4');
});

test('notify: raised twice, one row', async () => {
  const st = { tables: { notifications: [] } };
  const stub = await startStub(st);
  process.env.SUPABASE_URL = stub.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub-key';
  try {
    for (let run = 0; run < 2; run++) {
      const n = await check(at('2026-11-27'), four);
      await upsert('notifications', [n], { onConflict: 'owner,dedupe_key' });
    }
    assert.equal(st.tables.notifications.length, 1);
  } finally {
    await stub.close();
  }
});
