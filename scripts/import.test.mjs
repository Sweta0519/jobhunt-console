import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEligible, slugify, transform, resolveOutreachIds } from './import.mjs';

const o = (id, name, url = null, parent_id = null) => ({ id, person_name: name, person_url: url, parent_id });

test('outreach ids: no collision keeps every id', () => {
  const r = resolveOutreachIds([o('q_0001', 'A'), o('q_0030', 'B')], [o('q_0001', 'A')]);
  assert.deepEqual(r.rows.map((x) => x.id), ['q_0001', 'q_0030']);
  assert.equal(r.remapped.length, 0);
});

test('outreach ids: same person under the same id is a legacy import, id kept', () => {
  const r = resolveOutreachIds([o('q_0005', ' Ann  Lee ')], [o('q_0005', 'ann lee')]);
  assert.equal(r.rows[0].id, 'q_0005');
});

test('outreach ids: different person under the same id gets jn_ prefix, stable on re-run', () => {
  const live = [o('q_0019', 'Danushka Jayamaha')];
  const r = resolveOutreachIds([o('q_0019', 'Camilo Sierra')], live);
  assert.equal(r.rows[0].id, 'jn_q_0019');
  assert.deepEqual(r.remapped, [['q_0019', 'jn_q_0019']]);
  const again = resolveOutreachIds([o('q_0019', 'Camilo Sierra')], [...live, o('jn_q_0019', 'Camilo Sierra')]);
  assert.equal(again.rows[0].id, 'jn_q_0019');
});

test('outreach ids: parent_id follows the remapping', () => {
  const live = [o('q_0019', 'Danushka')];
  const r = resolveOutreachIds([o('q_0019', 'Camilo'), o('q_0040', 'Camilo', null, 'q_0019')], live);
  assert.equal(r.rows[1].id, 'q_0040');
  assert.equal(r.rows[1].parent_id, 'jn_q_0019');
});

test('outreach ids: person_url wins over name when both rows have one', () => {
  const live = [o('q_0007', 'Sam', 'https://li/x')];
  assert.equal(resolveOutreachIds([o('q_0007', 'Sam', 'https://li/y')], live).rows[0].id, 'jn_q_0007');
  assert.equal(resolveOutreachIds([o('q_0007', 'Other name', 'https://li/x')], live).rows[0].id, 'q_0007');
  assert.equal(resolveOutreachIds([o('q_0007', 'sam', null)], live).rows[0].id, 'q_0007');
});

test('slugify normalises company names', () => {
  assert.equal(slugify('ClickHouse'), 'clickhouse');
  assert.equal(slugify('Domino Data Lab'), 'domino-data-lab');
  assert.equal(slugify('Salmon Group Ltd.'), 'salmon-group-ltd');
  assert.equal(slugify(''), '');
});

test('eligibility keeps Germany and EU remote, rejects elsewhere', () => {
  // Her rule: Germany remote, or EU/EMEA-wide remote. Nothing else counts.
  assert.equal(isEligible({ location: 'Germany', remote: true }), true);
  assert.equal(isEligible({ location: 'European Union', remote: true }), true);
  assert.equal(isEligible({ location: 'EMEA', remote: true }), true);
  assert.equal(isEligible({ location: 'Berlin, Germany', workplaceType: 'Remote', remote: true }), true);
  assert.equal(isEligible({ location: 'United States', remote: true }), false);
  assert.equal(isEligible({ location: 'Remote - India', remote: true }), false);
  assert.equal(isEligible({ location: 'Poland', remote: true }), false, 'a single non-German EU country is not EU-wide remote');
});

test('the word "remote" never qualifies a posting on its own', () => {
  // The bug this guards: any location containing "Remote" used to pass, which
  // put Poland, the Netherlands and Spain at the top of the list.
  assert.equal(isEligible({ location: 'Poland (Remote)', remote: true }), false);
  assert.equal(isEligible({ location: 'Netherlands (Remote)', remote: true }), false);
  assert.equal(isEligible({ location: 'Spain (Remote)', remote: true }), false);
  assert.equal(isEligible({ location: 'Remote - United States', remote: true }), false);
  // A bare "Remote" names no country yet, so it stays in and she can check it.
  assert.equal(isEligible({ location: 'Remote', remote: true }), true);
  assert.equal(isEligible({ location: '', remote: true }), true);
});

test('a posting that requires German is flagged, never eligible', () => {
  assert.equal(isEligible({ location: 'Germany', remote: true, germanRequired: true }), false);
});

test('on-site is not eligible however good the location', () => {
  assert.equal(isEligible({ location: 'Germany', remote: false }), false);
});

test('transform maps statuses and never invents one', () => {
  const out = transform({
    jobnet: {
      jobs: [{ id: 'j1', company: 'Acme', companyNorm: 'acme', title: 'TSE', status: 'weird', location: 'Germany', remote: true }],
      people: [],
      connections: [],
      companies: {},
    },
    queue: { items: [{ id: 'q_1', personName: 'A', channel: 'nonsense', status: 'bogus' }] },
    posts: { items: [{ id: 'p_1', format: 'odd', status: 'invented' }] },
    questions: { items: [] },
  });
  assert.equal(out.jobs[0].status, 'found', 'unknown job status falls back to found');
  assert.equal(out.outreach[0].status, 'draft', 'unknown outreach status falls back to draft');
  assert.equal(out.outreach[0].channel, 'message');
  assert.equal(out.posts[0].status, 'draft');
  assert.equal(out.posts[0].format, 'text');
});

test('description is clipped so full job text never reaches the database', () => {
  const long = 'x'.repeat(5000);
  const out = transform({
    jobnet: { jobs: [{ id: 'j1', company: 'Acme', title: 'T', description: long }], people: [], connections: [], companies: {} },
    queue: null,
    posts: null,
    questions: null,
  });
  assert.equal(out.jobs[0].excerpt.length, 400);
});

test('an upstream PR contribution takes its company from the repo owner', () => {
  const out = transform({
    jobnet: { jobs: [], people: [], connections: [], companies: {} },
    queue: null,
    posts: null,
    questions: {
      items: [
        {
          id: 'manual:supabase/supabase#50594',
          source: 'manual',
          title: 'docs PR',
          url: 'https://example.com',
          status: 'answered',
          answerUrl: 'https://github.com/supabase/supabase/pull/50594',
          answeredAt: '2026-09-18T00:00:00Z',
        },
      ],
    },
  });
  assert.equal(out.contributions.length, 1);
  assert.equal(out.contributions[0].kind, 'pr');
  assert.equal(out.contributions[0].company, 'supabase');
  assert.equal(out.contributions[0].company_slug, 'supabase');
});

test('a published post becomes a contribution, a draft does not', () => {
  const out = transform({
    jobnet: { jobs: [], people: [], connections: [], companies: {} },
    queue: null,
    questions: null,
    posts: {
      items: [
        { id: 'p_1', status: 'published', title: 'Live', publishedUrl: 'https://linkedin.com/x', publishedAt: '2026-09-15T00:00:00Z' },
        { id: 'p_2', status: 'draft', title: 'Not yet' },
      ],
    },
  });
  assert.equal(out.contributions.length, 1);
  assert.equal(out.contributions[0].title, 'Live');
});
