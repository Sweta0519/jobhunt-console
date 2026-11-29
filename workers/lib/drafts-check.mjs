// Friday check: is next week's plan filled?
//
// The weekly routine drops drafts through the ingest RPC. If by Friday (Berlin)
// fewer than 5 posts cover next Monday to Friday, she should hear it, with a
// pointer to whether the routine ran at all this week.

const BERLIN_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const BERLIN_DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', weekday: 'short' });

const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * @param {{ now?: Date, selectPosts: (query:string)=>Promise<any[]>, selectIngest: (query:string)=>Promise<any[]>, owner: string }} a
 * @returns the notification to raise, or null
 */
export async function draftsMissing({ now = new Date(), selectPosts, selectIngest, owner }) {
  if (BERLIN_DAY.format(now) !== 'Fri') return null;
  const today = BERLIN_DATE.format(now);
  const monday = addDays(today, 3);
  const friday = addDays(today, 7);
  const thisMonday = addDays(today, -4);

  const rows = await selectPosts(
    `?select=id&post_date=gte.${monday}&post_date=lte.${friday}&status=in.(draft,approved,rendered)`
  );
  const count = (rows || []).length;
  if (count >= 5) return null;

  // Berlin is UTC+1/+2, so midnight Berlin is at most 2 hours before midnight UTC.
  const since = new Date(Date.parse(`${thisMonday}T00:00:00Z`) - 2 * 3_600_000).toISOString();
  const ingests = await selectIngest(`?select=at&kind=eq.ingest&ok=is.true&at=gte.${since}`);
  const ran = (ingests || []).length > 0;

  return {
    kind: 'drafts_missing',
    severity: 'action',
    title: `Next week has ${count} of 5 posts`,
    body: ran
      ? 'The weekly routine sent drafts this week, but the plan is still short.'
      : 'The weekly routine has not sent drafts this week.',
    url: '/posts',
    entity_ref: 'drafts',
    owner,
    // One alert per week and count: it comes again only if the count changes.
    dedupe_key: `drafts:${monday}:${count}`,
  };
}
