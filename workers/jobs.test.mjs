// Guards the title filter in jobs.mjs.
//
// These import the real RELEVANT and CLEARLY_NOT rather than restating them,
// because a test with its own copy once reported green while the worker was
// quietly dropping a role she wanted.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELEVANT, CLEARLY_NOT, eligibleFrom, titleFilters, withDefaults, scoreFor, eligibleFor, storeDescriptions } from './jobs.mjs';
import { locationFit, opensToGermanyEU } from './lib/jobfit/jobfit.mjs';

const keeps = (title) => RELEVANT.test(title) && !CLEARLY_NOT.test(title);

test('keeps the support-family titles she is actually looking for', () => {
  for (const title of [
    'Senior Customer Support Engineer',
    'Technical Support Engineer',
    'Technical Customer Engineer (EMEA)',
    'Customer Success Engineer',
    'Technical Account Manager',
    'Forward Deployed Engineer',
    'Solutions Engineer',
    'Solutions Architect',
    'Solutions Consultant',
    'Implementation Specialist',
    'Onboarding Manager',
    'Service Desk Analyst',
    'Escalation Engineer',
    'Support Engineer, International',
    'Internal Tools Support Engineer',
    'IT Help Desk Specialist',
    'Customer Reliability Engineer',
  ]) {
    assert.equal(keeps(title), true, `should keep: ${title}`);
  }
});

test('"Solutions" as a product line is not a role family', () => {
  // Both are live on careers.reap.global and both used to register as relevant,
  // because RELEVANT matched a bare "solutions?". They survived only because
  // the location gate dropped them afterwards.
  assert.equal(RELEVANT.test('Senior Software Engineer, Card Solutions'), false);
  assert.equal(RELEVANT.test('Engineering Manager, Card Solutions (Global Expansion)'), false);
});

test('drops the obvious non-matches', () => {
  for (const title of [
    'Account Executive',
    'Sales Development Representative',
    'Product Designer',
    'Working Student, Marketing',
    'Support Engineer Intern',
    'Customer Success Internship',
    'Backend Engineer',
    'Tech Lead, Security and Identity Platform',
    'Senior Site Reliability Engineer (APAC)',
    'Lead, Transaction Monitoring - Financial Crime Operations',
  ]) {
    assert.equal(keeps(title), false, `should drop: ${title}`);
  }
});

test('a profile without titles keeps her filters', () => {
  const f = titleFilters({});
  assert.equal(f.relevant, RELEVANT);
  assert.equal(f.exclude, CLEARLY_NOT);
});

test("another field's titles replace hers, both ways", () => {
  // Her CLEARLY_NOT drops "software engineer", exactly what a developer wants.
  const f = titleFilters({ titles: { relevant: 'software engineer|developer', exclude: 'intern|sales' } });
  assert.equal(f.relevant.test('Senior Software Engineer'), true);
  assert.equal(f.exclude.test('Senior Software Engineer'), false);
  assert.equal(f.relevant.test('Technical Support Engineer'), false);
});

test('remote-or-home drops an office job in another German city', () => {
  const p = withDefaults({ roles: [], skills: {}, eligibility: 'remote-or-home', locations: { hybridOkCities: ['hamburg'] } });
  assert.equal(eligibleFor('Berlin, Germany', false, false, p), false);
  assert.equal(eligibleFor('Germany (Remote)', true, false, p), true);
  assert.equal(eligibleFor('Hamburg, Germany', false, false, p), true);
  assert.equal(eligibleFor('Remote: EMEA', true, true, p), false); // German required
  // Without the switch, her rule is unchanged: any German city passes.
  assert.equal(eligibleFor('Berlin, Germany', false, false, withDefaults({})), true);
});

test('an engineer is not docked for a posting that wants production code', () => {
  const job = {
    title: 'Senior Software Engineer',
    company: 'Acme',
    location: 'Remote, Germany',
    description: 'You will contribute production-quality code to our product. Java, Kafka, AWS.',
  };
  const base = withDefaults({ roles: ['senior software engineer'], skills: { core: ['java', 'kafka', 'aws'] } });
  const docked = scoreFor(job, base);
  const engineer = scoreFor(job, { ...base, codePenalty: false });
  assert.equal(docked.breakdown.code, -10);
  assert.equal(engineer.breakdown.code, 0);
  assert.equal(engineer.total, Math.min(100, docked.total + 10));
});

test("a stored profile does not inherit her support skills", () => {
  const p = withDefaults({ roles: ['data analyst'], skills: { core: ['sql', 'tableau'] } });
  assert.deepEqual(Object.keys(p.skills), ['core']);
  assert.deepEqual(p.roles, ['data analyst']);
  // Unset sections still come from the defaults, so scoring never meets undefined.
  assert.ok(Array.isArray(p.rolePenalties));
  assert.ok(p.locations.remoteRegions.length > 0);
});

// Full posting text for the resume drafts. All data is invented.
function fakeDb(existing = []) {
  const written = [];
  return {
    written,
    select: async () => existing,
    selectAll: async () => existing,
    upsert: async (table, rows) => { written.push(...rows.map((r) => ({ table, ...r }))); return rows.length; },
  };
}

test('storeDescriptions keeps board text, resolves aggregator rows, and caps lookups', async () => {
  const rows = [
    { id: 'greenhouse:acme:1', url: 'https://example.invalid/1' },
    { id: 'rr:2', url: 'https://boards.greenhouse.io/acme/jobs/2' },
    { id: 'rr:3', url: 'https://example.invalid/3' },
    { id: 'rr:4', url: 'https://example.invalid/4' },
  ];
  const full = new Map([
    ['greenhouse:acme:1', { text: 'Board text.' }],
    ['rr:2', { text: null, summary: 'Short summary 2.' }],
    ['rr:3', { text: null, summary: 'Short summary 3.' }],
    ['rr:4', { text: null, summary: 'Short summary 4.' }],
  ]);
  const db = fakeDb();
  const asked = [];
  const out = await storeDescriptions(db, rows, full, {
    maxResolve: 2,
    wait: async () => {},
    resolve: async (url) => { asked.push(url); return url.includes('greenhouse') ? 'Resolved full text.' : null; },
  });
  assert.deepEqual(out, { stored: 4, resolved: 1, summary: 2 });
  assert.equal(asked.length, 2, 'at most maxResolve lookups');
  const by = Object.fromEntries(db.written.map((w) => [w.job_id, w]));
  assert.equal(by['greenhouse:acme:1'].kind, 'board');
  assert.equal(by['rr:2'].kind, 'resolved');
  assert.equal(by['rr:2'].description, 'Resolved full text.');
  assert.equal(by['rr:3'].kind, 'summary');
  assert.equal(by['rr:4'].kind, 'summary');
  assert.ok(db.written.every((w) => w.table === 'job_descriptions' && /^[0-9a-f]{64}$/.test(w.sha)));
});

test('storeDescriptions skips unchanged text and already-resolved rows', async () => {
  const { createHash } = await import('node:crypto');
  const sha = createHash('sha256').update('Same text.').digest('hex');
  const db = fakeDb([
    { job_id: 'greenhouse:acme:1', sha, kind: 'board' },
    { job_id: 'rr:2', sha: 'old', kind: 'resolved' },
  ]);
  const full = new Map([
    ['greenhouse:acme:1', { text: 'Same text.' }],
    ['rr:2', { text: null, summary: 'Summary.' }],
  ]);
  let asked = 0;
  const out = await storeDescriptions(db, [{ id: 'greenhouse:acme:1' }, { id: 'rr:2', url: 'x' }], full, {
    wait: async () => {}, resolve: async () => { asked++; return null; },
  });
  assert.deepEqual(out, { stored: 0, resolved: 0, summary: 0 });
  assert.equal(asked, 0);
  assert.equal(db.written.length, 0);
});

test('storeDescriptions caps stored text at 60000 characters', async () => {
  const db = fakeDb();
  await storeDescriptions(db, [{ id: 'ashby:acme:1' }], new Map([['ashby:acme:1', { text: 'x'.repeat(70000) }]]), { wait: async () => {} });
  assert.equal(db.written[0].description.length, 60000);
});

// A bare "Remote" names no country. eligibleFrom passes it, so scoring must not zero it.
// All text below is invented.
const fit = (location, description = '') => locationFit({ title: 'Technical Support Engineer', location, description }, withDefaults({})).score;

test('a location that is only the word remote scores 12, not 0', () => {
  for (const loc of ['Remote', 'Remote Remote', 'Remote - Remote', 'Fully remote']) {
    assert.equal(fit(loc, 'Help customers debug their setup.'), 12, loc);
  }
  assert.doesNotMatch(locationFit({ title: 'X', location: 'Remote Remote', description: '' }, withDefaults({})).label, /Remote Remote/);
});

test('a bare remote whose text names Germany or the EU is confirmed', () => {
  assert.equal(fit('Remote', 'We hire anywhere in Europe, including Germany.'), 19);
  assert.equal(fit('Remote Remote', 'Open to candidates across the EU.'), 19);
});

test('bare remote does not rescue US-only, other countries or restrictions', () => {
  assert.equal(fit('Remote', 'Applicants must be US-based only.'), 0);
  assert.equal(fit('Remote Remote', 'You must be authorized to work in the United States.'), 0);
  assert.equal(fit('Remote Brazil'), 0);
  assert.equal(fit('Remote, India'), 0);
  assert.equal(fit('Remote, Netherlands'), 0);
  assert.equal(fit('Remote', 'You must be located in Brazil.'), 0);
});

test('a PostHog-shaped bare-remote posting clears the 70 cutoff', () => {
  const job = {
    title: 'Technical Support Engineer',
    company: 'Examplehog',
    location: 'Remote Remote',
    description: 'Join our B2B SaaS support team. You will troubleshoot customer issues with the REST API, SQL, logs and webhooks, using Zendesk and Jira, and escalate bugs to engineers. Debugging, root cause analysis, documentation and clear communication with developers matter. Linux, JavaScript, Python, Docker and AWS are useful. We use AI and automation to triage tickets.',
  };
  const s = scoreFor(job, withDefaults({}));
  assert.equal(s.breakdown.location, 12);
  assert.ok(s.total >= 70, 'total ' + s.total);
  assert.equal(eligibleFor(job.location, s.remote, s.germanRequired, withDefaults({})), true);
});

// Country from the board API is appended to the location text. All text invented.
import { withCountries } from './lib/boards/fetch.mjs';
const ashbyLoc = (loc, countries, desc = '', secondary = []) => withCountries([loc, ...secondary], countries, true, desc);
const elig = (loc) => eligibleFrom(loc, true, false);

test('Ashby Remote + United States is 0 and not eligible', () => {
  const loc = ashbyLoc('Remote', ['United States'], 'Open to working the East Coast hours.', ['East']);
  assert.equal(loc, 'Remote, East, United States Remote');
  assert.equal(fit(loc, 'Open to working the East Coast hours.'), 0);
  assert.equal(elig(loc), false);
  assert.match(locationFit({ title: 'X', location: loc, description: '' }, withDefaults({})).label, /United States only/);
});

test('Ashby Remote + Germany is full score and eligible', () => {
  const loc = ashbyLoc('Remote', ['Germany']);
  assert.equal(fit(loc), 20);
  assert.equal(elig(loc), true);
});

test('Ashby Remote + no country stays at 12 and eligible', () => {
  const loc = ashbyLoc('Remote', []);
  assert.equal(fit(loc, 'Help customers.'), 12);
  assert.equal(elig(loc), true);
});

test('a secondary location in Germany among others is allowed', () => {
  const loc = ashbyLoc('Remote', ['United States'], '', ['Germany', 'Canada']);
  assert.equal(elig(loc), true);
  assert.equal(fit(loc), 20);
});

test('US address but text says remote within EMEA is allowed (Ashby defaults to HQ)', () => {
  const desc = 'This role is remote within EMEA.';
  assert.equal(ashbyLoc('Remote', ['United States'], desc), 'Remote Remote');
  assert.equal(fit('Remote, United States Remote', desc), 19);
  assert.equal(fit('Remote Remote', desc), 19);
  assert.equal(fit('Remote, Worldwide'), 12);
});

test('US time zone phrases in the text mark a bare remote as US-only', () => {
  assert.equal(fit('Remote Remote', 'Must overlap US time zones.'), 0);
});

test('EU and US time zones together in the text keep a bare remote eligible', () => {
  const desc = "We provide support across EU and US time zones, and we're hiring in both.";
  const r = locationFit({ title: 'Technical Support Engineer', location: 'Remote Remote', description: desc }, withDefaults({}));
  assert.ok(r.score > 0, 'score ' + r.score);
  assert.equal(r.score, 19);
  assert.doesNotMatch(r.label, /US\/Canada only/);
});

// LiteLLM-shaped: Ashby lists one country, title and text open the role to EMEA.
const litellm = {
  title: 'Senior Support Engineer, EMEA and APAC',
  location: 'India Remote',
  description: "We're looking for a Senior Support Engineer based in EMEA or APAC to own our support queue in those time zones. Own the support queue for EMEA and APAC customers.",
};

test('Ashby India + EMEA title and text is eligible and text-confirmed (19)', () => {
  const p = withDefaults({});
  assert.equal(eligibleFor('India Remote', true, false, p), false); // location alone: still rejected
  assert.equal(eligibleFor(litellm.location, true, false, p, { title: litellm.title, description: litellm.description }), true);
  const lf = locationFit({ ...litellm, workplaceType: 'Remote' }, p);
  assert.equal(lf.score, 19);
  assert.match(lf.label, /text confirms Germany\/EU-wide/);
});

test('non-German country location: EMEA is not ruled out, a pinned place is', () => {
  const t = (title, description) => ({ title, description });
  const E = (loc, title, description) => eligibleFrom(loc, true, false, t(title, description));
  // real postings
  assert.equal(E('India Remote', 'Senior Support Engineer, EMEA and APAC', "We're looking for a Senior Support Engineer based in EMEA or APAC to own our support queue"), true);
  assert.equal(E('France Remote', 'Senior Customer Success - EMEA', "help us keep delivering value to our customers in EMEA. You'll be based in Europe and work remotely."), true);
  assert.equal(E('Spain - Barcelona Remote', 'Clinical Support Team Lead (Spain)', 'lead a team based in several European locations. Plan coverage across European time zones. Based in or willing to relocate to Barcelona, and able to work from our office'), false);
  assert.equal(E('Saudi Arabia Remote', 'Customer Success Manager (Middle East)', 'Based in Saudi Arabia and working remotely. You report to the VP of Customer Success EMEA.'), false);
  assert.equal(E('Spain, Italy Remote', 'Solution Engineer - SEMEA', "collaborating across Europe, North America. We let you work from wherever you're based."), false);
  assert.equal(E('France Remote', 'Support Engineer - EMEA', ''), true);
  // text-only rules
  assert.equal(E('Spain Remote', 'Support Engineer', 'Based in Europe, with experience in SaaS.'), true);
  assert.equal(E('Spain Remote', 'Support Engineer', 'EMEA-based, covering EMEA business hours'), true);
  assert.equal(E('Spain Remote', 'Support Engineer', 'Cover European time zones for customers in EMEA.'), false);
  assert.equal(E('France Remote', 'Support Engineer - EMEA', 'Please work from our Madrid office.'), false);
  assert.equal(E('France Remote', 'Support Engineer - EMEA', 'Based in Spain. We also hire in Germany.'), true); // Germany wins
  assert.equal(eligibleFrom('Spain Remote', true, false, t('Support Engineer', 'we hire remotely in Spain, Portugal and Germany')), true);
  assert.equal(eligibleFrom('Spain Remote', true, false, t('Support Engineer', 'You must be located in Spain or Portugal. Germany office is separate.')), false);
  assert.equal(eligibleFrom('United Kingdom, Germany, Spain Remote', true, false), true);
  assert.equal(eligibleFrom('Remote', true, false), true);
  assert.equal(eligibleFrom('Europe Remote', true, false), true);
  assert.equal(eligibleFrom('Remote, Global', true, false), true);
  assert.equal(eligibleFrom('Worldwide', true, false), true);
  assert.equal(eligibleFrom('Remote - EMEA', true, false), true);
  assert.equal(eligibleFrom('Spain Remote', true, true, t('Support', 'hiring in Germany')), false); // German required
});

test('a country named in the title is not cured by a bare Remote', () => {
  const E = (title, loc) => eligibleFrom(loc, true, false, { title, description: '' });
  assert.equal(E('Senior Solutions Architect (South Korea)', 'Remote'), false);
  assert.equal(E('Support Engineer (AMER - Weekends)', 'Remote, AMER Remote'), false);
  assert.equal(E('Technical Support Engineer, UK', 'Remote'), false);
  assert.equal(E('Support Engineer, Germany', 'Remote'), true);
  assert.equal(E('Support Engineer (Germany or UK)', 'Remote'), true);
  assert.equal(E('Technical Support Engineer - EMEA', 'United Kingdom, Germany Remote'), true);
  assert.equal(E('TAM (EMEA, Paris)', 'Remote'), true);
  assert.equal(E('Customer Engineer (Arabic speaking)', 'Albania, Algeria, Germany, Spain Remote'), true);
  assert.equal(E('Support Engineer', 'Remote'), true);
  assert.equal(E('Support Engineer (Georgia)', 'Remote'), false);
  assert.equal(E('Georgia Tech Support Engineer', 'Remote'), true);
  assert.equal(E('Support Engineer (South Korea)', 'Germany Remote'), true);
});

test('Ashby India with no EMEA in title or text stays rejected', () => {
  const p = withDefaults({});
  const t = { title: 'Support Engineer', description: 'Own the support queue for our customers.' };
  assert.equal(eligibleFor('Remote, India', true, false, p, t), false);
});

test('bare EMEA customers alone does not confirm', () => {
  assert.equal(opensToGermanyEU('Own the support queue for EMEA and APAC customers.'), false);
  assert.equal(opensToGermanyEU('Engineer based in EMEA or APAC'), true);
  assert.equal(opensToGermanyEU('EMEA-based, covering EMEA business hours'), true);
});

test('EMEA title but text restricts to India stays rejected (documented choice)', () => {
  const p = withDefaults({});
  const t = { title: 'Support Engineer (EMEA)', description: 'You must be located in India.' };
  assert.equal(eligibleFor('India Remote', true, false, p, t), false);
  assert.equal(eligibleFor('India Remote', true, true, p, { title: litellm.title, description: litellm.description }), false); // German required
});
