import { requireOwner } from '../../lib/supabase'
import { outcomeLine, roundsReached, FEED_CREDITS, type Job } from '../../lib/queries'
import {
  PageHeader,
  ViewTabs,
  Toolbar,
  ChipLink,
  Empty,
  StatusBadge,
  ScoreRing,
  ExternalLink,
  formatDay,
} from '../../components/ui'
import { ActionButton } from '../../components/ActionButton'
import { JobPromptButton } from '../../components/JobPromptButton'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Logo } from '../../components/Logo'
import { LocationText } from '../../components/LocationText'
import { FilterBar } from '../../components/Interactive'
import { setJobStatus, setInterviewRounds, requestDraft } from '../../actions'

// Exactly the columns the Job type uses; select('*') shipped the rest for nothing.
const JOB_COLUMNS =
  'id,company,company_slug,title,url,careers_url,location,score,score_notes,german_required,eligible,status,closed,first_seen_at,posted_date,applied_at,interviewed,interview_rounds,outcome_at,outcome_note,outcome_source,source,backlog,draft_requested_at'

const BOARD_TOP = 8

/** Compact place for a board card: "Germany and 12 more", else the first two entries. */
function shortLocation(text?: string | null) {
  if (!text) return 'location unknown'
  const items = text.split(',').map((s) => s.trim()).filter(Boolean)
  if (items.length <= 2) return items.join(', ') || 'location unknown'
  if (items.some((s) => /^germany\b/i.test(s))) return `Germany and ${items.length - 1} more`
  return `${items.slice(0, 2).join(', ')} and ${items.length - 2} more`
}

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Jobs' }

export default async function Jobs({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; outcome?: string; year?: string; sort?: string; stage?: string }>
}) {
  const sp = await searchParams
  const view = sp.view || 'open'
  const outcome = sp.outcome || 'all'
  // The current year is the search that matters; older applications came in
  // with the LinkedIn export and are history, not a pipeline.
  const thisYear = String(new Date().getFullYear())
  const year = sp.year || thisYear
  const { supabase, primary: isPrimary } = await requireOwner()

  // Applications are fetched by status, not by score: the rows that matter
  // most here often have no score at all (imported from the inbox, or added
  // by hand), and a score-ordered page limit silently dropped every one.
  const APPLIED = ['applied', 'shortlisted', 'interview', 'rejected']
  const [{ data: scored }, { data: apps }, { data: cos }, { data: drafts }] = await Promise.all([
    // Only rows a view can show: ineligible rows used to eat the 400 and push real roles off.
    supabase
      .from('jobs')
      .select(JOB_COLUMNS)
      .not('status', 'in', `(${APPLIED.join(',')})`)
      .eq('closed', false)
      .or('eligible.eq.true,german_required.eq.true')
      .order('score', { ascending: false, nullsFirst: false })
      .limit(400),
    supabase.from('jobs').select(JOB_COLUMNS).in('status', APPLIED),
    supabase.from('companies').select('slug,name,logo_path'),
    // Row level security returns nothing for anyone but her.
    supabase.from('resume_drafts').select('id,job_id,status').in('status', ['draft', 'approved']),
  ])
  const draftOf = new Map((drafts || []).map((d) => [d.job_id as string, d as { id: string; status: string }]))
  const all = [...((scored as Job[]) || []), ...((apps as Job[]) || [])]
  const logos = new Map((cos || []).map((c) => [c.slug, c.logo_path as string | null]))

  // Rejections belong in the applied view: an application that ended is still
  // an application, and hiding it made every row read "Applied" forever.
  const yearOf = (j: Job) => (j.applied_at || j.first_seen_at || '').slice(0, 4)
  const appliedAll = all
    .filter((j) => APPLIED.includes(j.status))
    .sort((a, b) => (b.outcome_at || b.applied_at || '').localeCompare(a.outcome_at || a.applied_at || ''))
  const years = [...new Set(appliedAll.map(yearOf).filter(Boolean))].sort().reverse()
  const applied = year === 'all' ? appliedAll : appliedAll.filter((j) => yearOf(j) === year)
  const german = all.filter((j) => j.german_required && !j.closed)
  // Newest first by default. A role posted this week she can still be early
  // to; a high-scoring one from three weeks ago has already been picked over.
  // Score remains one tap away.
  const sort = sp.sort === 'score' ? 'score' : 'newest'
  const postedAt = (j: Job) => j.posted_date || j.first_seen_at?.slice(0, 10) || ''
  const byNewest = (a: Job, b: Job) => postedAt(b).localeCompare(postedAt(a)) || (b.score ?? -1) - (a.score ?? -1)
  // Roles already open when their board was first read are kept apart: they never notified and never draft.
  const live = (j: Job) => j.eligible && !j.closed && !APPLIED.includes(j.status)
  const backlog = all.filter((j) => live(j) && j.backlog).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const open = all
    .filter((j) => live(j) && !j.backlog)
    .sort(sort === 'newest' ? byNewest : (a, b) => (b.score ?? -1) - (a.score ?? -1))
  const funnel = {
    applied: applied.length,
    interviewed: applied.filter((j) => roundsReached(j) > 0 || j.status === 'interview').length,
    rejected: applied.filter((j) => j.status === 'rejected').length,
    waiting: applied.filter((j) => j.status === 'applied').length,
  }

  // Within the applied view, one more cut: what happened. "Waiting" is the
  // uncomfortable one and deserves its own count.
  const byOutcome = {
    all: applied,
    waiting: applied.filter((j) => j.status === 'applied'),
    interview: applied.filter((j) => j.status === 'interview' || (roundsReached(j) > 0 && j.status !== 'rejected')),
    rejected: applied.filter((j) => j.status === 'rejected'),
    rejected_interview: applied.filter((j) => j.status === 'rejected' && roundsReached(j) > 0),
  }
  // Open roles that already have a CV draft (her only; the second owner never sees drafts).
  const stage = sp.stage === 'cv' && isPrimary ? 'cv' : ''
  const withDraft = (j: Job) => draftOf.has(j.id)
  const openList = stage === 'cv' ? open.filter(withDraft) : open
  const shown =
    view === 'applied'
      ? byOutcome[outcome as keyof typeof byOutcome] ?? applied
      : view === 'german'
        ? german
        : view === 'backlog'
          ? backlog
          : openList

  // Pipeline board: each role sits in one column, best match first. The CV column is hers alone.
  const byScore = (a: Job, b: Job) => (b.score ?? -1) - (a.score ?? -1)
  const nextOf = (key: string, j: Job) => {
    if (key === 'found') {
      if (!isPrimary) return 'Next: review and apply'
      return j.draft_requested_at ? 'Next: wait for the CV draft' : 'Next: draft a CV'
    }
    if (key === 'cv') return 'Next: review and apply'
    if (key === 'applied') {
      const days = j.applied_at ? Math.max(0, Math.floor((Date.now() - new Date(j.applied_at).getTime()) / 86_400_000)) : null
      return days == null ? 'Next: follow up' : `Next: follow up, day ${days}`
    }
    return 'Next: prep and follow up'
  }
  const columns = [
    { key: 'found', badge: 'col_found', note: 'Open roles, best match first', jobs: open.filter((j) => !(isPrimary && withDraft(j))).sort(byScore), href: '/jobs?sort=score' },
    ...(isPrimary
      ? [{ key: 'cv', badge: 'col_cv', note: 'Drafted, not yet applied', jobs: open.filter(withDraft).sort(byScore), href: '/jobs?stage=cv' }]
      : []),
    {
      key: 'applied',
      badge: 'col_applied',
      note: 'This year, no interview yet',
      jobs: byOutcome.waiting.filter((j) => !j.interviewed).sort(byScore),
      href: '/jobs?view=applied&outcome=waiting',
    },
    { key: 'interview', badge: 'col_interview', note: 'Any round reached', jobs: [...byOutcome.interview].sort(byScore), href: '/jobs?view=applied&outcome=interview' },
  ]
  const board = view === 'board'

  return (
    <>
      <main className={`shell${board ? ' shell-wide' : ''}`}>
        <PageHeader title="Jobs">
          <p>
            Only Germany remote or EU-wide remote counts. Roles requiring German are kept
            separately, never mixed in.
          </p>
        </PageHeader>

        <Toolbar label="Jobs layout">
          <ChipLink href="/jobs" active={!board}>List</ChipLink>
          <ChipLink href="/jobs?view=board" active={board}>Board</ChipLink>
        </Toolbar>

        {!board && (
        <ViewTabs
          label="Job lists"
          items={[
            { href: '/jobs', label: 'Open', count: open.length, active: view === 'open' },
            { href: '/jobs?view=applied', label: 'Applied', count: appliedAll.length, active: view === 'applied' },
            { href: '/jobs?view=german', label: 'Needs German', count: german.length, active: view === 'german' },
            ...(backlog.length > 0
              ? [{ href: '/jobs?view=backlog', label: 'Already open', count: backlog.length, active: view === 'backlog' }]
              : []),
          ]}
        />
        )}

        {board && (
          <div className="board" style={{ '--cols': columns.length } as CSSProperties}>
            {columns.map((c) => (
              <section key={c.key} className="board-col">
                <div className="board-head">
                  <StatusBadge status={c.badge} />
                  <span className="board-count num">{c.jobs.length}</span>
                </div>
                <p className="board-note">{c.note}</p>
                {c.jobs.length === 0 && <p className="board-empty">Nothing here.</p>}
                {c.jobs.slice(0, BOARD_TOP).map((j) => (
                  <article key={j.id} className="board-card">
                    <div className="board-card-main">
                      <h3 className="board-title">
                        {j.careers_url || j.url ? <ExternalLink href={(j.careers_url || j.url)!}>{j.title}</ExternalLink> : j.title}
                      </h3>
                      <div className="board-meta">{j.company} · {shortLocation(j.location)}</div>
                      <div className="board-next">{nextOf(c.key, j)}</div>
                    </div>
                    <ScoreRing score={j.score} small />
                  </article>
                ))}
                {c.jobs.length > 0 && (
                  <Link href={c.href} className="board-more">Show all {c.jobs.length}</Link>
                )}
              </section>
            ))}
          </div>
        )}

        {!board && view === 'open' && open.length > 0 && (
          <Toolbar
            label="Sort jobs"
            meta={
              <span className="num">
                {open.filter((j) => postedAt(j) >= new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)).length} posted in the last 7 days
              </span>
            }
          >
            <ChipLink href="/jobs" active={sort === 'newest'}>Newest first</ChipLink>
            <ChipLink href="/jobs?sort=score" active={sort === 'score'}>Best match first</ChipLink>
          </Toolbar>
        )}

        {!board && view === 'applied' && appliedAll.length > 0 && (
          <>
            <Toolbar label="Year" scroll>
              {years.map((y) => (
                <ChipLink
                  key={y}
                  href={`/jobs?view=applied&year=${y}${outcome !== 'all' ? `&outcome=${outcome}` : ''}`}
                  count={appliedAll.filter((j) => yearOf(j) === y).length}
                  active={year === y}
                >
                  {y}
                </ChipLink>
              ))}
              <ChipLink
                href={`/jobs?view=applied&year=all${outcome !== 'all' ? `&outcome=${outcome}` : ''}`}
                count={appliedAll.length}
                active={year === 'all'}
              >
                All years
              </ChipLink>
            </Toolbar>
            <Toolbar label="Outcome" meta={<span className="num">{funnel.interviewed} reached an interview</span>}>
              <ChipLink href={`/jobs?view=applied&year=${year}`} count={byOutcome.all.length} active={outcome === 'all'}>All</ChipLink>
              <ChipLink href={`/jobs?view=applied&year=${year}&outcome=waiting`} count={byOutcome.waiting.length} active={outcome === 'waiting'}>Waiting</ChipLink>
              <ChipLink href={`/jobs?view=applied&year=${year}&outcome=interview`} count={byOutcome.interview.length} active={outcome === 'interview'}>Interviewing</ChipLink>
              <ChipLink href={`/jobs?view=applied&year=${year}&outcome=rejected`} count={byOutcome.rejected.length} active={outcome === 'rejected'}>Rejected</ChipLink>
              <ChipLink href={`/jobs?view=applied&year=${year}&outcome=rejected_interview`} count={byOutcome.rejected_interview.length} active={outcome === 'rejected_interview'}>Rejected after interview</ChipLink>
            </Toolbar>
          </>
        )}

        {board ? null : shown.length === 0 ? (
          <Empty>Nothing here.</Empty>
        ) : (
            <FilterBar
              key={`${view}|${sort}|${year}|${outcome}|${stage}`}
              placeholder="Filter by company, title or location…  (press /)"
              total={shown.length}
            >
            {shown.map((j) => (
              <article
                key={j.id}
                className="card"
                data-search={`${j.company} ${j.title} ${j.location ?? ''} ${j.status}`}
              >
                <div className="spread">
                  <h3 className="card-title title-lead">
                    <Logo name={j.company} slug={j.company_slug} path={logos.get(j.company_slug ?? '')} />
                    {j.careers_url || j.url ? <ExternalLink href={(j.careers_url || j.url)!}>{j.title}</ExternalLink> : j.title}
                  </h3>
                  <ScoreRing score={j.score} />
                </div>
                <div className="card-meta">
                  {j.company} · {j.location ? <LocationText text={j.location} /> : 'location unknown'}
                  {j.posted_date ? ` · posted ${formatDay(j.posted_date)}` : ''}
                  {FEED_CREDITS[j.source] && (
                    <>
                      {' · via '}
                      <ExternalLink href={FEED_CREDITS[j.source].url}>{FEED_CREDITS[j.source].label}</ExternalLink>
                    </>
                  )}
                </div>
                <div className="card-tags">
                  <StatusBadge status={j.status} />
                  {j.status === 'rejected' && roundsReached(j) > 0 && (
                    <span className="chip">after round {roundsReached(j)}</span>
                  )}
                  {draftOf.get(j.id) && (
                    <Link href={`/resumes/${draftOf.get(j.id)!.id}`}>
                      <StatusBadge status={draftOf.get(j.id)!.status === 'draft' ? 'draft_ready' : 'approved'} />
                    </Link>
                  )}
                  {j.backlog && <StatusBadge status="backlog" />}
                  {j.german_required && <span className="chip">German required</span>}
                  {j.closed && j.status !== 'rejected' && <span className="chip">closed</span>}
                  {outcomeLine(j) && <span className="card-meta">{outcomeLine(j)}</span>}
                </div>
                {j.outcome_note && view === 'applied' && (
                  <p className="card-note">{j.outcome_note}</p>
                )}
                {j.score_notes?.location && (
                  <p className="card-note">{j.score_notes.location}</p>
                )}
                <div className="card-actions">
                  {!APPLIED.includes(j.status) && (
                    <ActionButton action={setJobStatus.bind(null, j.id, 'applied')}>
                      Mark applied
                    </ActionButton>
                  )}
                  {['applied', 'shortlisted'].includes(j.status) && (
                    <ActionButton action={setJobStatus.bind(null, j.id, 'interview')}>
                      Interviewing
                    </ActionButton>
                  )}
                  {['applied', 'shortlisted', 'interview'].includes(j.status) && (
                    <ActionButton
                      action={setJobStatus.bind(null, j.id, 'rejected')}
                      confirm={`Record a rejection from ${j.company}?`}
                    >
                      Rejected
                    </ActionButton>
                  )}
                  {APPLIED.includes(j.status) && roundsReached(j) < 10 && (
                    <ActionButton small action={setInterviewRounds.bind(null, j.id, roundsReached(j) + 1)}>
                      + round
                    </ActionButton>
                  )}
                  {APPLIED.includes(j.status) && roundsReached(j) > 0 && (
                    <ActionButton small action={setInterviewRounds.bind(null, j.id, roundsReached(j) - 1)}>
                      - round
                    </ActionButton>
                  )}
                  {isPrimary && ['found', 'saved'].includes(j.status) && !j.closed && !draftOf.get(j.id) && (
                    j.draft_requested_at ? (
                      <StatusBadge status="queued" />
                    ) : (
                      <ActionButton action={requestDraft.bind(null, j.id)}>Draft a CV</ActionButton>
                    )
                  )}
                  <JobPromptButton
                    job={{
                      company: j.company,
                      title: j.title,
                      url: j.url,
                      location: j.location,
                      score: j.score,
                      score_notes: j.score_notes,
                      german_required: j.german_required,
                    }}
                  />
                </div>
              </article>
            ))}
            </FilterBar>
        )}
      </main>
    </>
  )
}
