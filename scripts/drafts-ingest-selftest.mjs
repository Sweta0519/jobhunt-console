#!/usr/bin/env node
// Exercises the drafts-ingest RPC rejections against a database that has
// migration 0019 applied. NEVER point it at the live project.
//
//   SELFTEST_SUPABASE_URL=... SELFTEST_ANON_KEY=... SELFTEST_TOKEN=... \
//     node scripts/drafts-ingest-selftest.mjs
//
// SELFTEST_TOKEN must be the plaintext whose sha256 is in that database's
// jobhunt.secrets `drafts_ingest`. Only rejections are sent, so nothing is
// inserted. The 20-calls-a-day cap counts every call: run it on a scratch
// database, and expect the cap to trip if you run it twice in a day.

const url = process.env.SELFTEST_SUPABASE_URL;
const anon = process.env.SELFTEST_ANON_KEY;
const token = process.env.SELFTEST_TOKEN;
if (!url || !anon || !token) {
  console.error('set SELFTEST_SUPABASE_URL, SELFTEST_ANON_KEY and SELFTEST_TOKEN');
  process.exit(2);
}

async function rpc(fn, args) {
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json', 'Content-Profile': 'jobhunt' },
    body: JSON.stringify(args),
  });
  return r.json();
}

const berlinToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dow = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
function nextWeekday(from, wanted) {
  let d = addDays(from, 1);
  while (!wanted(dow(d))) d = addDays(d, 1);
  return d;
}
const today = berlinToday();
const weekday = nextWeekday(addDays(today, 7), (w) => w >= 1 && w <= 5);
const saturday = nextWeekday(today, (w) => w === 6);

const good = (over = {}) => ({
  post_date: weekday, format: 'card', pillar: 'selftest', title: 'Selftest', size: '4x5',
  card: { type: 'stat' }, caption: { hook: 'h', body: 'b', cta: 'c', hashtags: ['test'] },
  ...over,
});

const cases = [
  ['no token', () => rpc('ingest_drafts', { p_token: null, p_posts: [good()] }), (r) => r.code === 'auth'],
  ['bad token', () => rpc('ingest_drafts', { p_token: 'x'.repeat(43), p_posts: [good()] }), (r) => r.code === 'auth'],
  ['extra key status', () => rpc('ingest_drafts', { p_token: token, p_posts: [good({ status: 'approved' })] }), (r) => r.code === 'invalid' && r.rule === 'unknown_key'],
  ['client id', () => rpc('ingest_drafts', { p_token: token, p_posts: [good({ id: 'p_0001' })] }), (r) => r.code === 'invalid' && r.rule === 'client_id'],
  ['11 posts', () => rpc('ingest_drafts', { p_token: token, p_posts: Array.from({ length: 11 }, () => good()) }), (r) => r.code === 'invalid' && r.rule === 'max_10_per_call'],
  ['bad card type', () => rpc('ingest_drafts', { p_token: token, p_posts: [good({ card: { type: 'nope' } })] }), (r) => r.code === 'invalid' && r.rule === 'card_type'],
  ['saturday date', () => rpc('ingest_drafts', { p_token: token, p_posts: [good({ post_date: saturday })] }), (r) => r.code === 'invalid' && (r.rule === 'weekday' || r.rule === 'date_range')],
  ['duplicate date in batch', () => rpc('ingest_drafts', { p_token: token, p_posts: [good(), good()] }), (r) => r.code === 'invalid' && r.rule === 'duplicate_in_batch'],
  ['plan_view bad token', () => rpc('plan_view', { p_token: 'x'.repeat(43), p_from: today, p_to: addDays(today, 7) }), (r) => r.code === 'auth'],
  ['plan_view window too wide', () => rpc('plan_view', { p_token: token, p_from: today, p_to: addDays(today, 40) }), (r) => r.code === 'invalid'],
];

// date_taken needs a row on `weekday`. Pass SELFTEST_TAKEN_DATE (a weekday inside the window
// that already has a non-skipped post in the scratch database) to enable it.
if (process.env.SELFTEST_TAKEN_DATE) {
  cases.push(['date taken', () => rpc('ingest_drafts', { p_token: token, p_posts: [good({ post_date: process.env.SELFTEST_TAKEN_DATE })] }), (r) => r.code === 'date_taken']);
}

let failed = 0;
for (const [name, run, check] of cases) {
  const r = await run();
  const ok = check(r);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(r)}`}`);
}
if (failed) process.exit(1);
