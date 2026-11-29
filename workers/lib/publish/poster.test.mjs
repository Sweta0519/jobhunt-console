import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posters, posterSlide, themeFor, THEMES } from './poster.mjs';
import { htmlFor, renderHash } from './render.mjs';

const cfg = { author: { name: 'Sweta Sahoo', title: 'Senior Customer Support Engineer' } };
const ctx = (item = {}) => ({ cfg, size: 'tall', theme: themeFor(item) });

test('themeFor: console by default for every pillar, explicit override wins', () => {
  for (const pillar of ['playbooks', 'tools', 'career', 'lessons', 'metrics', undefined]) assert.equal(themeFor({ pillar }).name, 'console');
  assert.equal(themeFor({ pillar: 'tools', theme: 'editorial' }).name, 'editorial');
  assert.equal(themeFor({ card: { theme: 'paper' } }).name, 'paper');
  assert.equal(themeFor({ theme: 'nope' }).name, 'console');
  assert.ok(THEMES.mint && THEMES.bold);
});

test('renderHash changes with theme override only', () => {
  const a = { id: 'a', format: 'card', title: 't', card: { type: 'stat' } };
  assert.equal(renderHash(a), renderHash({ ...a, pillar: 'tools' }));
  assert.notEqual(renderHash(a), renderHash({ ...a, theme: 'mint' }));
});

test('flow renders steps, YES/NO, end', () => {
  const c = { type: 'flow', title: 'Is it a [[bug]]?', steps: [{ q: 'Repro with curl?', yes: 'Note request ID', no: 'Ask HAR' }, { q: 'Fresh key fails?', yes: 'Scope problem' }], end: 'Escalate with repro' };
  const h = posters.flow(c, ctx());
  for (const s of ['Repro with curl?', 'Note request ID', 'Ask HAR', 'Fresh key fails?', 'Escalate with repro', 'YES', 'NO', '<span class="hl">bug</span>']) assert.ok(h.includes(s), s);
});

test('stat renders big number, label, rows, source', () => {
  const h = posters.stat({ type: 'stat', title: 'T', big: '$1.75B', bigLabel: 'lost a year', rows: [{ label: 'Cause', text: 'Slow **replies**' }], source: 'Sample data' }, ctx());
  for (const s of ['$1.75B', 'lost a year', 'Cause', '<b class="lbl">replies</b>', 'Sample data']) assert.ok(h.includes(s), s);
});

test('split renders both panels, labels, takeaways', () => {
  const h = posters.split({ type: 'split', title: 'T', leftLabel: 'Before', rightLabel: 'After', left: { heading: 'Urgent!!', lines: ['broken'] }, right: { heading: 'Clear', lines: ['**Impact:** 14 accounts'] }, takeaways: ['Lead with impact', 'Name the ask'] }, ctx());
  for (const s of ['Before', 'After', 'Urgent!!', 'broken', 'Clear', '<b class="lbl">Impact:</b>', 'Lead with impact', 'Name the ask']) assert.ok(h.includes(s), s);
});

test('stack renders layers, items, side panel', () => {
  const h = posters.stack({ type: 'stack', title: 'T', layers: [{ name: 'Edge', items: ['CDN', 'WAF'] }, { name: 'API', items: ['Auth'] }, { name: 'Data', items: ['Cache'] }], side: { title: 'Signals', items: ['HAR file'] } }, ctx());
  for (const s of ['Edge', 'CDN', 'WAF', 'API', 'Cache', 'Signals', 'HAR file']) assert.ok(h.includes(s), s);
  assert.ok(!posters.stack({ type: 'stack', title: 'T', layers: [{ name: 'A', items: ['x'] }] }, ctx()).includes('sk2-side"'));
});

test('ticket renders id, subject, meta, numbered markers, callouts', () => {
  const h = posters.ticket({ type: 'ticket', title: 'T', ticket: { id: '#48213', subject: 'Webhooks stopped', meta: ['P2', 'Enterprise'], body: ['No events arrive. {1}', 'Secret rotated. {2}'] }, callouts: [{ n: 1, note: 'Start with the diff' }, { n: 2, note: 'Signing secret' }] }, ctx());
  for (const s of ['#48213', 'Webhooks stopped', 'Enterprise', 'No events arrive.', 'Start with the diff', 'Signing secret']) assert.ok(h.includes(s), s);
  assert.ok(!h.includes('{1}') && !h.includes('{2}'));
  assert.ok(h.includes('class="tk-b"'));
});

test('console deck step slide gets a progress rail, other themes do not', () => {
  const step = { kind: 'step', number: 1, title: 'Pick five roles', body: 'Not fifty.' };
  const withRail = posterSlide(step, 1, 5, ctx());
  assert.ok(withRail.includes('Pick five roles') && withRail.includes('box-shadow:0 0 0 5px'));
  assert.ok(!posterSlide(step, 1, 5, { ...ctx(), theme: THEMES.mint }).includes('box-shadow:0 0 0 5px'));
  assert.ok(!posterSlide({ kind: 'cover', title: 'x' }, 0, 5, ctx()).includes('box-shadow:0 0 0 5px'));
});

test('htmlFor dispatches new card types', () => {
  for (const type of ['flow', 'stat', 'split', 'stack', 'ticket']) {
    const out = htmlFor({ format: 'card', card: { type, title: 'T' }, size: 'tall' }, cfg);
    assert.equal(out.length, 1, type);
  }
});
