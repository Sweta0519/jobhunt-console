// Master CV + model output = the document. Pure: no imports, no env.
//
// Everything pinned (name, contact, employers, titles, locations, dates,
// education, awards, links) is copied from the master. The model contributes
// only text and ids, so it cannot alter a fact it never wrote.

/** Trim; a dash between digits becomes a hyphen, any other long dash a comma. */
export function normText(s) {
  return String(s ?? '')
    .trim()
    .replace(/(?<=\d)\s*[–—]\s*(?=\d)/g, '-')
    .replace(/\s*[–—]\s*/g, ', ');
}

const TAGLINE_MAX = 140; // schema.mjs limit

const ci = (w) => w.replace(/[a-z]/gi, (c) => `[${c.toUpperCase()}${c.toLowerCase()}]`);
const ACRONYMS = ['EMEA', 'APAC', 'AMER', 'AMERICAS', 'NA', 'NAM', 'LATAM', 'EU', 'UK', 'US', 'USA', 'DACH', 'ANZ', 'CET', 'CEST', 'EST', 'EDT', 'PST', 'PDT', 'CST', 'GMT', 'UTC', 'BST', 'IST', 'ET', 'PT'];
const REGION_WORDS = ['Europe', 'European', 'Germany', 'German', 'Remote', 'Worldwide', 'Global', 'France', 'Spain', 'Italy', 'Netherlands', 'Ireland', 'Austria', 'Switzerland', 'Poland', 'Portugal', 'Sweden', 'Denmark', 'Norway', 'Finland', 'Belgium', 'UK', 'Britain', 'Canada', 'Australia', 'India', 'Japan', 'Singapore', 'Brazil', 'Mexico', 'Berlin', 'Munich', 'Hamburg', 'Frankfurt', 'Cologne', 'London', 'Dublin', 'Paris', 'Madrid', 'Barcelona', 'Lisbon', 'Amsterdam', 'Vienna', 'Zurich', 'Warsaw', 'Stockholm', 'Copenhagen', 'Sydney', 'Tokyo', 'Toronto', 'New York', 'San Francisco'];
const TOK = `(?:${ACRONYMS.join('|')}|${REGION_WORDS.map((w) => w.split(' ').map(ci).join('\s+')).join('|')})`;
const TOK_LIST = String.raw`${TOK}(?:\s*(?:[,/&]|\b[Aa][Nn][Dd]\b|\b[Oo][Rr]\b)?\s*${TOK})*`;
const BRACKETED = new RegExp(String.raw`\s*[(\[]\s*${TOK_LIST}\s*[)\]]`, 'g');
const TRAILING = new RegExp(String.raw`(?:\s*[,\-\u2013\u2014:|/]\s*|\s+)${TOK_LIST}\s*$`);

/** Job title without region, location and time-zone qualifiers. '' when nothing is left. */
export function roleTitle(jobTitle) {
  let t = String(jobTitle ?? '').trim().replace(BRACKETED, '');
  if (new RegExp(`^${TOK_LIST}$`).test(t)) return '';
  for (let prev = null; prev !== t;) { prev = t; t = t.replace(TRAILING, '').trim(); }
  t = t.replace(/(?:\s*[,\-–—:|/&(\[]|\s+[Aa][Nn][Dd])+\s*$/, '').trim();
  return t;
}

/**
 * Headline rule: starts with the posting's job title (region qualifiers stripped, see roleTitle), then the master
 * tagline's other " | " segments. No " | " in the master: "<title> | <master>".
 * Trailing segments drop while over the length cap.
 */
export function taglineFor(jobTitle, masterTagline, description = '') {
  const title = roleTitle(jobTitle);
  const master = String(masterTagline ?? '').trim();
  // A segment naming n8n only stays when the posting itself is about n8n or workflow automation.
  const wantsN8n = /\bn8n\b|workflow automation/i.test(`${jobTitle ?? ''}\n${description ?? ''}`);
  const keep = (s) => wantsN8n || !/\bn8n\b/i.test(s);
  if (!title) {
    if (!master.includes(' | ')) return master;
    const all = master.split(' | ').map((x) => x.trim()).filter(Boolean);
    return [all[0], ...all.slice(1).filter(keep)].join(' | ');
  }
  const segs = master.split(' | ').map((x) => x.trim()).filter(Boolean);
  const rest = (master.includes(' | ') ? segs.slice(1) : segs).filter(keep);
  const parts = [title, ...rest];
  while (parts.length > 1 && parts.join(' | ').length > TAGLINE_MAX) parts.pop();
  return parts.join(' | ');
}

const bulletOut = (b) => ({ text: normText(b.text), from: (b.from || []).map(String) });

export function normalizeOutput(output) {
  const o = output || {};
  return {
    ...o,
    tagline: normText(o.tagline),
    summary: normText(o.summary),
    skills: (o.skills || []).map((g) => ({ ...g, items: (g.items || []).map(normText) })),
    experience: (o.experience || []).map((r) => ({ ...r, bullets: (r.bullets || []).map(bulletOut) })),
    open_source: (o.open_source || []).map(bulletOut),
    projects: (o.projects || []).map((p) => ({ ...p, bullets: (p.bullets || []).map(bulletOut) })),
    requirements: (o.requirements || []).map((r) => ({ ...r, text: normText(r.text), note: normText(r.note) })),
  };
}

/** `job` ({ title }) is optional: with a title, the tagline is set by code, not the model. */
export function composeDoc(master, rawOutput, job = null, description = job?.description ?? '') {
  const output = normalizeOutput(rawOutput);
  const groups = new Map((master.skills || []).map((g) => [g.id, g]));
  const seenGroup = new Set();
  const skills = [];
  for (const g of output.skills) {
    const m = groups.get(g.group);
    if (!m || seenGroup.has(g.group)) continue;
    seenGroup.add(g.group);
    skills.push({ id: m.id, label: m.label, items: g.items });
  }

  // Roles always in master order: a CV stays reverse-chronological.
  const roleOut = new Map();
  for (const r of output.experience) if (!roleOut.has(r.role)) roleOut.set(r.role, r);
  const experience = [];
  for (const m of master.experience || []) {
    const r = roleOut.get(m.id);
    if (!r) continue;
    experience.push({
      id: m.id, title: m.title, company: m.company, location: m.location, dates: m.dates,
      bullets: r.bullets,
    });
  }

  const projOut = new Map();
  for (const p of output.projects) if (!projOut.has(p.project)) projOut.set(p.project, p);
  const mp = new Map((master.projects || []).map((p) => [p.id, p]));
  const projects = [];
  for (const p of output.projects) {
    const m = mp.get(p.project);
    if (!m || projOut.get(p.project) !== p) continue;
    projects.push({ id: m.id, title: m.title, meta: m.meta, bullets: p.bullets });
  }
  // Every master project stays in every draft, whatever the model returned.
  // One it left out is appended after the model's order, with the master's text.
  const present = new Set(projects.map((p) => p.id));
  for (const m of master.projects || []) {
    if (present.has(m.id)) continue;
    projects.push({
      id: m.id, title: m.title, meta: m.meta,
      bullets: (m.bullets || []).map((b) => ({ text: b.text, from: [String(b.id)] })),
    });
  }

  return {
    schema: 1,
    name: master.name,
    contact: master.contact,
    tagline: job?.title ? taglineFor(job.title, master.tagline, description) : output.tagline,
    summary: output.summary,
    skills,
    languages: master.languages,
    experience,
    open_source: output.open_source,
    projects,
    education: master.education,
    awards: master.awards,
    links: master.links,
  };
}
