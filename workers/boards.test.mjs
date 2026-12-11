// The probe worker, pure rules first and then the real worker against the
// in-memory database with fixture answers. All names are invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { candidateStatus, nextProbeAt, pickCompanies, probeRank, autoTie, eligibleRoles } from './boards.mjs';
import { titleFilters, withDefaults } from './jobs.mjs';
import { startStub } from './lib/resume/fixtures/stub-db.mjs';
import { runWorker } from './lib/boards/fixtures/exec.mjs';

const BOARDS = fileURLToPath(new URL('./boards.mjs', import.meta.url));
const A = '00000000-0000-4000-8000-0000000000b1';
const B = '00000000-0000-4000-8000-0000000000b2';
const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();

test('review needs a relevant title or a marked company, else it is parked; rejected and empty store nothing', () => {
  assert.equal(candidateStatus('confirmed', 0, {}), 'confirmed');
  assert.equal(candidateStatus('review', 2, {}), 'review');
  assert.equal(candidateStatus('review', 0, {}), 'parked');
  assert.equal(candidateStatus('review', 0, { is_target: true }), 'review');
  assert.equal(candidateStatus('review', 0, { priority: true }), 'review');
  assert.equal(candidateStatus('rejected', 5, {}), null);
  assert.equal(candidateStatus('empty', 5, {}), null);
});

test('next look: a month plus up to 3 days after a clean run, a day after a failure', () => {
  const now = 1_000_000_000_000;
  assert.equal(Date.parse(nextProbeAt(true, now, () => 0)) - now, 30 * DAY);
  assert.ok(Date.parse(nextProbeAt(true, now, () => 0.999)) - now < 33 * DAY);
  assert.equal(Date.parse(nextProbeAt(false, now)) - now, DAY);
});

test('pick: due companies without a board, requested first, blocked ones never, limit and requested-only', () => {
  const now = Date.now();
  const list = [
    { slug: 'a', name: 'A' },
    { slug: 'b', name: 'B', probe_requested_at: iso(now) },
    { slug: 'c', name: 'C', board_block: 'staffing' },
    { slug: 'd', name: 'D', next_probe_at: iso(now + DAY) },
    { slug: 'e', name: 'E', is_target: true },
    { slug: 'f', name: 'F', board_kind: 'ashby', board_token: 'f', board_fail_count: 14 },
    { slug: 'g', name: 'G', board_kind: 'ashby', board_token: 'g', board_fail_count: 2 },
  ];
  assert.deepEqual(pickCompanies(list, { now }).map((c) => c.slug), ['b', 'e', 'a', 'f']);
  assert.deepEqual(pickCompanies(list, { now, limit: 2 }).map((c) => c.slug), ['b', 'e']);
  assert.deepEqual(pickCompanies(list, { now, requestedOnly: true }).map((c) => c.slug), ['b']);
  assert.ok(probeRank({ probe_requested_at: 'x' }) < probeRank({ priority: true }));
});

// --- auto-confirm rules ---------------------------------------------------------
const ev = (o = {}) => ({ nameExact: false, nameNear: false, mention: 0, domainKnown: false, domainName: false, ...o });
test('autoTie: domain, name, mention, and the vetoes', () => {
  const co = { name: 'Acme Robotics', domain: null };
  assert.equal(autoTie(co, ev({ domainName: true }), 'ashby', 'acmerobotics', { name: null }), 'domain');
  assert.equal(autoTie({ ...co, domain: 'acme.io' }, ev({ domainKnown: true }), 'ashby', 'x', {}), 'domain');
  assert.equal(autoTie({ ...co, domain: 'acme.io' }, ev({ nameExact: true }), 'ashby', 'x', {}), null, 'known domain not linked');
  assert.equal(autoTie(co, ev({ nameExact: true }), 'greenhouse', 'x', { name: 'Acme Robotics' }), 'name');
  assert.equal(autoTie({ name: 'Ab' }, ev({ nameExact: true }), 'greenhouse', 'ab', {}), null, 'name under 4 chars');
  assert.equal(autoTie(co, ev({ nameNear: true }), 'greenhouse', 'x', {}), null, 'nameNear alone');
  assert.equal(autoTie(co, ev({ domainName: true, careers: true, trustedDomain: false }), 'ashby', 'x', {}), null, 'untrusted careers');
  assert.equal(autoTie(co, ev({ mention: 0.9 }), 'ashby', 'acme-robotics', { name: null }), 'mention');
  assert.equal(autoTie(co, ev({ mention: 0.9 }), 'ashby', 'other', { name: null }), null, 'token is not the name');
  assert.equal(autoTie(co, ev({ mention: 0.9 }), 'ashby', 'acmerobotics', { name: 'Someone' }), null, 'board has a different name');
  assert.equal(autoTie(co, ev({ mention: 0.5 }), 'ashby', 'acmerobotics', { name: null }), null, 'weak mention');
});

test('eligibleRoles: needs title filter, eligibility and an explicit region; uses the owner profile', () => {
  const ctx = { profile: withDefaults({}), ...titleFilters({}) };
  const p = (o) => ({ title: 'Support Engineer', location: '', description: '', ...o });
  assert.equal(eligibleRoles([p({})], ctx, 'Acme').length, 0, 'blank location is not explicit');
  assert.equal(eligibleRoles([p({ location: 'New York, United States, Germany' })], ctx, 'Acme').length, 1, 'secondary location names Germany');
  assert.equal(eligibleRoles([p({ location: 'Remote, United States', remote: true })], ctx, 'Acme').length, 0);
  assert.equal(eligibleRoles([p({ title: 'Support Engineer (EMEA)', location: 'Remote', remote: true })], ctx, 'Acme').length, 1);
  assert.equal(eligibleRoles([p({ title: 'Backend Engineer', location: 'Berlin' })], ctx, 'Acme').length, 0);
  assert.equal(eligibleRoles([p({ title: 'Customer Success - EMEA', location: 'France Remote', remote: true, description: 'Based in EMEA.' })], ctx, 'Acme').length, 1, 'EMEA title and based in EMEA is not ruled out');
  assert.equal(eligibleRoles([p({ title: 'Customer Success - EMEA', location: 'Saudi Arabia Remote', remote: true, description: 'Based in Saudi Arabia and working remotely.' })], ctx, 'Acme').length, 0, 'pinned to a non-German place is not auto-confirm');
  const profB = withDefaults({ titles: { relevant: 'backend', exclude: 'zzzz' } });
  const ctxB = { profile: profB, ...titleFilters(profB) };
  assert.equal(eligibleRoles([p({ title: 'Backend Engineer', location: 'Berlin' })], ctxB, 'Acme').length, 1);
  assert.equal(eligibleRoles([p({ location: 'Berlin' })], ctxB, 'Acme').length, 0);
});

// --- the worker ---------------------------------------------------------------
const longHtml = (extra) => `<p>${'We build tools for teams and we are hiring. '.repeat(8)}${extra}</p>`;
const gh = (name, titles, link) => ({ status: 200, json: { jobs: titles.map((t, i) => ({ id: 100 + i, title: t, absolute_url: `https://example.invalid/${i}`, location: { name: 'Berlin' }, content: longHtml(link), company_name: name, first_published: iso(Date.now() - 3 * DAY) })) } });
const ash = (extra, titles) => ({ status: 200, json: { jobs: titles.map((t, i) => ({ id: `id-${i}`, title: t, jobUrl: `https://example.invalid/${i}`, descriptionHtml: longHtml(extra), isListed: true })) } });

const ashRegion = (extra, titles, loc) => ({ status: 200, json: { jobs: titles.map((t, i) => ({ id: `id-${i}`, title: t, jobUrl: `https://example.invalid/${i}`, descriptionHtml: longHtml(extra), isListed: true, location: loc.location, secondaryLocations: (loc.secondary || []).map((l) => ({ location: l })), isRemote: !!loc.remote })) } });

function world() {
  const t = {
    allowed_user: [{ user_id: A, is_primary: true, label: 'canarylabel-a' }, { user_id: B, is_primary: false, label: 'canarylabel-b' }],
    settings: [{ owner: B, key: 'jobfit_profile', value: { roles: ['support engineer'], skills: { core: ['api'] } } }],
    companies: [
      { owner: A, slug: 'ashby-mention-co', name: 'Ashbymention', next_probe_at: iso(Date.now() + 10 * DAY) },
      { owner: A, slug: 'ashby-us-co', name: 'Ashbyus', next_probe_at: iso(Date.now() + 10 * DAY) },
      { owner: A, slug: 'initech-canarycorp', name: 'Initech Canarycorp', is_target: true },
      { owner: A, slug: 'zeta-staffing-partners', name: 'Zeta Staffing Partners' },
      { owner: A, slug: 'unmatched-widgets', name: 'Unmatched Widgets' },
      { owner: A, slug: 'parked-widgets', name: 'Parked Widgets' },
      { owner: A, slug: 'reviewed-widgets', name: 'Reviewed Widgets' },
      { owner: A, slug: 'flaky-co', name: 'Flaky Co' },
      { owner: A, slug: 'shared-co', name: 'Shared Co' },
      { owner: B, slug: 'shared-co', name: 'Shared Co' },
      { owner: B, slug: 'beta-owner-co', name: 'Beta Owner Co' },
    ],
    board_candidates: [
      { owner: A, company_slug: 'unmatched-widgets', kind: 'ashby', token: 'unmatchedwidgets', status: 'rejected' },
      { owner: A, company_slug: 'ashby-mention-co', kind: 'ashby', token: 'ashbymention', status: 'review', relevant: 1, last_checked_at: iso(Date.now() - 2 * DAY) },
      { owner: A, company_slug: 'ashby-us-co', kind: 'ashby', token: 'ashbyus', status: 'review', relevant: 1, last_checked_at: iso(Date.now() - 2 * DAY) },
    ],
    jobs: [], notifications: [], runs: [],
  };
  return { tables: t };
}

const U = (kind, token) =>
  ({
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=false`,
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
  })[kind];

const fixtures = {
  [U('greenhouse', 'initechcanarycorp')]: gh('Initech Canarycorp', ['Technical Support Engineer'], 'Visit https://initechcanarycorp.com'),
  [U('ashby', 'unmatchedwidgets')]: ash('About Unmatched Widgets', ['Technical Support Engineer']),
  [U('ashby', 'parkedwidgets')]: ash('About Parked Widgets', ['Backend Engineer']),
  [U('ashby', 'reviewedwidgets')]: ash('About Reviewed Widgets', ['Technical Support Engineer']),
  [U('ashby', 'ashbymention')]: ashRegion('About Ashbymention', ['Technical Support Engineer'], { location: 'London', secondary: ['Berlin, Germany'] }),
  [U('ashby', 'ashbyus')]: ashRegion('About Ashbyus', ['Technical Support Engineer'], { location: 'Remote, United States', remote: true }),
  [U('ashby', 'flaky')]: { status: 503, text: 'busy' },
  [U('ashby', 'flakyco')]: { status: 503, text: 'busy' },
  [U('ashby', 'zetastaffingpartners')]: ash('About Zeta Staffing Partners', ['Technical Support Engineer']),
  [U('ashby', 'betaownerco')]: ash('About Beta Owner Co', ['Support Engineer']),
};

test('probe: confirms, parks, reviews, keeps her decisions, blocks staffing, spaces the next look', async () => {
  const st = world();
  const stub = await startStub(st);
  try {
    const r = await runWorker(BOARDS, ['--owner', 'canarylabel-a'], { url: stub.url, fixtures });
    assert.equal(r.code, 0, r.out);
    const co = (slug, owner = A) => st.tables.companies.find((c) => c.slug === slug && c.owner === owner);
    const cand = (slug) => st.tables.board_candidates.find((c) => c.company_slug === slug && c.owner === A);
    // confirmed: name and its own domain agree
    assert.equal(co('initech-canarycorp').board_kind, 'greenhouse');
    assert.equal(co('initech-canarycorp').board_token, 'initechcanarycorp');
    assert.equal(co('initech-canarycorp').board_baselined_at, null, 'first poll is protected');
    // a mention alone never enables a board
    assert.equal(co('reviewed-widgets').board_kind, undefined);
    assert.equal(cand('reviewed-widgets').status, 'review');
    assert.equal(cand('parked-widgets').status, 'parked');
    // her earlier decision survives
    assert.equal(cand('unmatched-widgets').status, 'rejected');
    // staffing: blocked, never fetched
    assert.equal(co('zeta-staffing-partners').board_block, 'staffing');
    assert.ok(!r.asked.some((u) => u.includes('zetastaffing')));
    // clean miss: a month out. Transport failure: a day.
    const clean = Date.parse(co('shared-co').next_probe_at) - Date.now();
    assert.ok(clean > 29 * DAY && clean < 33.1 * DAY, `clean ${clean / DAY}`);
    const flaky = Date.parse(co('flaky-co').next_probe_at) - Date.now();
    assert.ok(flaky > 0.9 * DAY && flaky < 1.1 * DAY, `flaky ${flaky / DAY}`);
    assert.equal(co('flaky-co').probe_requested_at, null);
    // the other person is untouched by her run
    assert.equal(co('beta-owner-co', B).next_probe_at, undefined);
    assert.equal(co('shared-co', B).next_probe_at, undefined);
    assert.ok(!r.asked.some((u) => u.includes('betaownerco')));
    // no domain and not marked: no request to any company site
    assert.ok(!r.asked.some((u) => u.includes('robots.txt')), r.asked.join(' '));
    // every database request for a company is scoped to an owner
    for (const q of st.requests.filter((q) => ['companies', 'board_candidates'].includes(q.table) && q.method !== 'POST')) {
      assert.match(q.query, /owner=eq\./, `${q.method} ${q.table} ${q.query}`);
    }
    for (const q of st.requests.filter((q) => q.method === 'POST' && ['companies', 'board_candidates'].includes(q.table))) {
      assert.ok(q.body.every((row) => row.owner === A), 'rows carry her owner only');
    }
    // auto-confirm: a rechecked review candidate with an eligible role and a token that is the name
    assert.equal(co('ashby-mention-co').board_kind, 'ashby');
    assert.equal(co('ashby-mention-co').board_baselined_at, null);
    assert.equal(cand('ashby-mention-co').status, 'confirmed');
    assert.equal(cand('ashby-mention-co').evidence.auto, 'mention');
    assert.equal(st.tables.notifications.filter((n) => n.kind === 'boards_auto').length, 1);
    assert.ok(!/[–—]/.test(st.tables.notifications.find((n) => n.kind === 'boards_auto').body));
    // same company shape, US-only role: stays in review
    assert.equal(co('ashby-us-co').board_kind, undefined);
    assert.equal(cand('ashby-us-co').status, 'review');
    assert.equal(st.tables.notifications.filter((n) => n.kind === 'boards_review').length, 1);
    assert.equal(st.tables.runs.at(-1).ok, true);
  } finally {
    await stub.close();
  }
}, { timeout: 60000 });

test('probe: a second person is probed only in their own rows', async () => {
  const st = world();
  const stub = await startStub(st);
  try {
    const r = await runWorker(BOARDS, ['--owner', 'canarylabel-b'], { url: stub.url, fixtures });
    assert.equal(r.code, 0, r.out);
    assert.ok(st.tables.companies.find((c) => c.slug === 'beta-owner-co' && c.owner === B).next_probe_at);
    assert.equal(st.tables.companies.find((c) => c.slug === 'shared-co' && c.owner === A).next_probe_at, undefined);
    assert.ok(!r.asked.some((u) => u.includes('initechcanarycorp')));
  } finally {
    await stub.close();
  }
}, { timeout: 60000 });

test('in Actions the probe prints no company, token, domain or owner label', async () => {
  const st = world();
  const stub = await startStub(st);
  try {
    const r = await runWorker(BOARDS, [], { url: stub.url, fixtures, env: { GITHUB_ACTIONS: 'true' } });
    assert.equal(r.code, 0, r.out);
    for (const canary of ['canarycorp', 'initech', 'widgets', 'flaky', 'staffing', 'canarylabel', 'ashbyhq', 'greenhouse.io', 'example.invalid']) {
      assert.ok(!r.out.toLowerCase().includes(canary), `output contains ${canary}:\n${r.out}`);
    }
    assert.match(r.out, /probed \d+, confirmed \d+/);
    assert.ok(st.tables.companies.find((c) => c.slug === 'initech-canarycorp' && c.owner === A).board_kind, 'the run did work');
  } finally {
    await stub.close();
  }
}, { timeout: 90000 });
