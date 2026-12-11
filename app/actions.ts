'use server'

import { revalidatePath } from 'next/cache'
import { requireOwner } from './lib/supabase'
import { checkFacts } from '../workers/lib/resume/facts.mjs'
import { splitOutsideParens } from '../workers/lib/resume/parse-master.mjs'
import { checkEditedText } from '../workers/lib/apply/answer-facts.mjs'
import { cleanBankValue } from '../workers/lib/apply/bank.mjs'
import { parsePasted } from '../workers/lib/apply/paste.mjs'
import { cleanBlock } from '../workers/lib/apply/schema.mjs'
import type { ResumeDoc, MasterDoc, Requirement } from './lib/resumes'
import type { Form } from './lib/applications'

/**
 * Every write in the console goes through here.
 *
 * Two rules hold throughout:
 *   1. Nothing in this file sends anything. Approving a post schedules the
 *      publish worker; approving outreach only marks the text ready for her to
 *      paste into LinkedIn herself.
 *   2. The browser session carries the write, so row level security and the
 *      column grants apply. The service role key is never in this process.
 */

const now = () => new Date().toISOString()

function ok() {
  // The whole tree, layout included: the nav badge and the bell live in the
  // console layout, which a page-level revalidation would leave stale.
  revalidatePath('/', 'layout')
  return { ok: true as const }
}

function fail(message: string) {
  return { ok: false as const, message }
}

/** Outreach: draft -> approved. Still not sent; she pastes it into LinkedIn. */
export async function approveOutreach(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('outreach')
    .update({ status: 'approved', approved_at: now(), updated_at: now() })
    .eq('id', id)
    .eq('status', 'draft') // refuse to "approve" something already sent
  return error ? fail(error.message) : ok()
}

/**
 * The only place a message becomes "sent", and only because she says so after
 * pasting it into LinkedIn. Nothing automated sets this.
 */
export async function markOutreachSent(id: string) {
  const { supabase } = await requireOwner()
  const sent_at = now()
  // Follow-up lands five days later, matching the skill's f1Days.
  const followup_due_at = new Date(Date.now() + 5 * 86_400_000).toISOString()
  const { error } = await supabase
    .from('outreach')
    .update({ status: 'sent', sent_at, followup_due_at, updated_at: sent_at })
    .eq('id', id)
    .in('status', ['approved', 'draft'])
  return error ? fail(error.message) : ok()
}

export async function markOutreachReplied(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('outreach')
    .update({ status: 'replied', replied_at: now(), updated_at: now() })
    .eq('id', id)
  return error ? fail(error.message) : ok()
}

export async function skipOutreach(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('outreach')
    .update({ status: 'skipped', updated_at: now() })
    .eq('id', id)
    .in('status', ['draft', 'approved'])
  return error ? fail(error.message) : ok()
}

export async function editOutreach(id: string, body: string) {
  const { supabase } = await requireOwner()
  // Editing returns it to draft, matching the skills' behaviour: approval
  // applies to the words she read, not to whatever replaced them.
  const { error } = await supabase
    .from('outreach')
    .update({ body, status: 'draft', approved_at: null, updated_at: now() })
    .eq('id', id)
    .in('status', ['draft', 'approved'])
  return error ? fail(error.message) : ok()
}

/**
 * Posts: approving IS scheduling a real publish, so the caller must show the
 * date on the button, and a post dated today needs an explicit confirmation.
 */
export async function approvePost(id: string, confirmSameDay = false) {
  const { supabase } = await requireOwner()
  const { data: post, error: readError } = await supabase
    .from('posts')
    .select('post_date,status')
    .eq('id', id)
    .maybeSingle()
  if (readError) return fail(readError.message)
  if (!post) return fail('That post no longer exists.')
  if (post.status !== 'draft') return fail(`It is already ${post.status}.`)

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' })
  // The publish worker only picks up posts dated today, so approving a past date
  // would leave the post sitting at "approved" forever with no error anywhere.
  if (post.post_date && post.post_date < today) {
    return fail('This date has passed, so it would never publish. Move it to a new date first.')
  }
  if (post.post_date === today && !confirmSameDay) {
    return fail('This publishes today. Confirm to approve it.')
  }

  const { error } = await supabase
    .from('posts')
    .update({ status: 'approved', approved_at: now(), updated_at: now() })
    .eq('id', id)
    .eq('status', 'draft')
  return error ? fail(error.message) : ok()
}

export async function skipPost(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('posts')
    .update({ status: 'skipped', updated_at: now() })
    .eq('id', id)
    .in('status', ['draft', 'approved', 'rendered'])
  return error ? fail(error.message) : ok()
}

export async function movePost(id: string, date: string) {
  const { supabase } = await requireOwner()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Use a YYYY-MM-DD date.')
  const { error } = await supabase
    .from('posts')
    .update({ post_date: date, status: 'draft', approved_at: null, updated_at: now() })
    .eq('id', id)
  return error ? fail(error.message) : ok()
}

/**
 * Questions. Recording an answer also writes the evidence row, because the
 * record screen is what she pastes into an application.
 */
export async function markAnswered(id: string, url: string, note?: string) {
  const { supabase } = await requireOwner()
  if (!/^https?:\/\//.test(url)) return fail('Paste the link to your reply.')

  const answered_at = now()
  const { error } = await supabase
    .from('questions')
    .update({ status: 'answered', answered_at, answer_url: url, note: note || null, updated_at: answered_at })
    .eq('id', id)
  if (error) return fail(error.message)

  const { data: q } = await supabase
    .from('questions')
    .select('title,company,company_slug')
    .eq('id', id)
    .maybeSingle()
  if (q) {
    await supabase.from('contributions').insert({
      kind: 'answer',
      company: q.company,
      company_slug: q.company_slug,
      title: q.title,
      url,
      source_ref: id,
      happened_at: answered_at,
    })
  }
  return ok()
}

export async function skipQuestion(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('questions')
    .update({ status: 'skipped', updated_at: now() })
    .eq('id', id)
  return error ? fail(error.message) : ok()
}

/**
 * "Save for desktop". Claude Code is not on her phone, so triage on the train
 * has to leave something behind to pick up at the desk.
 */
export async function toggleStar(id: string, starred: boolean) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('questions')
    .update({ starred, updated_at: now() })
    .eq('id', id)
  return error ? fail(error.message) : ok()
}

export async function setJobStatus(id: string, status: string) {
  const { supabase } = await requireOwner()
  const allowed = ['found', 'saved', 'applied', 'shortlisted', 'interview', 'rejected', 'closed']
  if (!allowed.includes(status)) return fail('Unknown status.')
  const patch: Record<string, unknown> = { status, updated_at: now() }
  if (status === 'applied') patch.applied_at = now().slice(0, 10)
  // An outcome she records by hand is dated today and marked as hers, so a
  // later inbox scan refreshes only what came from the inbox.
  if (status === 'rejected' || status === 'interview') {
    patch.outcome_at = now().slice(0, 10)
    patch.outcome_source = 'manual'
    if (status === 'interview') patch.interviewed = true
  }
  // Interviewing means at least the first call happened; never lower a higher count.
  if (status === 'interview') {
    const { data } = await supabase.from('jobs').select('interview_rounds').eq('id', id).single()
    patch.interview_rounds = Math.max(data?.interview_rounds ?? 0, 1)
  }
  const { error } = await supabase.from('jobs').update(patch).eq('id', id)
  return error ? fail(error.message) : ok()
}

/** Furthest interview round reached (0 to 10). Does not touch status or the outcome source. */
export async function setInterviewRounds(id: string, n: number) {
  const { supabase } = await requireOwner()
  const rounds = Math.min(10, Math.max(0, Math.trunc(Number(n)) || 0))
  const { error } = await supabase
    .from('jobs')
    .update({ interview_rounds: rounds, interviewed: rounds > 0, updated_at: now() })
    .eq('id', id)
  return error ? fail(error.message) : ok()
}

/** Upstream pull requests and issues are recorded by hand. */
export async function addContribution(form: FormData) {
  const { supabase } = await requireOwner()
  const url = String(form.get('url') || '')
  const title = String(form.get('title') || '')
  const kind = String(form.get('kind') || 'pr')
  const company = String(form.get('company') || '') || null
  if (!/^https?:\/\//.test(url) || !title) return fail('A title and a link are required.')
  const { error } = await supabase
    .from('contributions')
    .insert({ kind, title, url, company, happened_at: now() })
  return error ? fail(error.message) : ok()
}

/**
 * Prep drills. "Done" is the only status that asks for anything: a level-3
 * drill produces a public artifact, so it wants the link, the same way an
 * answered question does. Lower levels may be done with a note alone.
 */
export async function setPrepStatus(id: string, status: string, evidence?: string, note?: string) {
  const { supabase } = await requireOwner()
  if (!['todo', 'doing', 'done', 'skipped'].includes(status)) return fail('Unknown status.')
  const url = (evidence || '').trim()
  if (url && !/^https?:\/\//.test(url)) return fail('Evidence should be a link.')

  if (status === 'done') {
    const { data: d } = await supabase.from('prep').select('level').eq('id', id).maybeSingle()
    if (d?.level === 3 && !url) return fail('A public drill needs the link to what you published.')
  }

  const patch: Record<string, unknown> = { status, updated_at: now() }
  if (url) patch.evidence_url = url
  if (note !== undefined) patch.note = note.trim() || null
  patch.done_at = status === 'done' ? now() : null
  const { error } = await supabase.from('prep').update(patch).eq('id', id)
  return error ? fail(error.message) : ok()
}

/** Clear notifications she has looked at. Workers write them; she only reads. */
export async function markNotificationsRead(ids: string[]) {
  const { supabase } = await requireOwner()
  if (!ids.length) return ok()
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: now() })
    .in('id', ids)
  return error ? fail(error.message) : ok()
}

/**
 * Resume drafts. Same rules as everywhere here: nothing is sent, the browser
 * session carries the write, and the messages are fixed strings because a draft
 * is personal data and an error message from the database may quote it. Never
 * log a doc: Vercel keeps logs too.
 */
export async function approveResume(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('resume_drafts')
    .update({ status: 'approved', approved_at: now(), updated_at: now() })
    .eq('id', id)
    .eq('status', 'draft')
  return error ? fail('Could not approve this draft.') : ok()
}

export async function rejectResume(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('resume_drafts')
    .update({ status: 'discarded', discarded_at: now(), approved_at: null, updated_at: now() })
    .eq('id', id)
    .in('status', ['draft', 'approved'])
  return error ? fail('Could not reject this draft.') : ok()
}

/** "Draft again": the next worker run picks it up. Her edits are replaced then. */
export async function requeueResume(id: string) {
  const { supabase } = await requireOwner()
  const { error } = await supabase
    .from('resume_drafts')
    .update({ status: 'queued', approved_at: null, updated_at: now() })
    .eq('id', id)
    .in('status', ['draft', 'discarded', 'failed', 'skipped'])
  return error ? fail('Could not queue this draft.') : ok()
}

/** Undo "Draft again" before the worker claims it: the old draft comes back. */
export async function cancelRequeue(id: string) {
  const { supabase } = await requireOwner()
  const { data, error } = await supabase
    .from('resume_drafts')
    .update({ status: 'draft', updated_at: now() })
    .eq('id', id)
    .eq('status', 'queued')
    .not('doc', 'is', null)
    .select('id')
  if (error) return fail('Could not keep the old draft.')
  if (!data || data.length === 0) return fail('It is already being redrafted.')
  return ok()
}

const MAX_EDIT = 800
const SEG = /^[A-Za-z0-9]{1,12}$/
const IDX = /^\d{1,2}$/

/**
 * Edit one piece of a draft. The path is checked against an allow-list, so a
 * crafted path cannot reach a pinned field (employers, titles, dates, links).
 * Her edits are flagged by the same fact check, never blocked: she is the
 * source of her own facts. Editing returns the draft to "draft" because
 * approval applies to the words she read.
 */
export async function editResumeField(id: string, path: string, text: string) {
  const { supabase } = await requireOwner()
  const value = String(text ?? '').trim()
  if (value.length > MAX_EDIT) return fail('That is too long.')

  const { data: row, error: readError } = await supabase
    .from('resume_drafts')
    .select('doc,updated_at,job_id,master_version,status,requirements')
    .eq('id', id)
    .maybeSingle()
  if (readError || !row || !row.doc) return fail('That draft no longer exists.')
  if (!['draft', 'approved'].includes(row.status)) return fail('This draft cannot be edited now.')

  const doc = structuredClone(row.doc) as ResumeDoc
  const seg = String(path).split('.')
  const [head] = seg

  if ((head === 'tagline' || head === 'summary') && seg.length === 1) {
    if (!value) return fail('This cannot be empty.')
    doc[head] = value
  } else if (head === 'skills' && seg.length === 2 && SEG.test(seg[1])) {
    const group = doc.skills.find((g) => g.id === seg[1])
    if (!group) return fail('Unknown field.')
    const items = splitOutsideParens(value) as string[]
    if (!items.length) return fail('This cannot be empty.')
    group.items = items
  } else if (head === 'open_source' && seg.length === 2 && IDX.test(seg[1])) {
    const list = doc.open_source
    const i = Number(seg[1])
    if (!list[i]) return fail('Unknown field.')
    if (value) list[i] = { ...list[i], text: value }
    else list.splice(i, 1)
  } else if ((head === 'experience' || head === 'projects') && seg.length === 3 && SEG.test(seg[1]) && IDX.test(seg[2])) {
    const owner = (doc[head] as { id: string; bullets: { text: string; from: string[] }[] }[]).find((r) => r.id === seg[1])
    const i = Number(seg[2])
    if (!owner || !owner.bullets[i]) return fail('Unknown field.')
    if (value) owner.bullets[i] = { ...owner.bullets[i], text: value }
    else if (owner.bullets.length > 1) owner.bullets.splice(i, 1)
    else return fail('The last bullet of a role cannot be removed.')
  } else {
    return fail('Unknown field.')
  }

  // Flags are recomputed against the master the draft was made from.
  const [{ data: master }, { data: job }, { data: desc }] = await Promise.all([
    supabase.from('master_cv').select('doc').eq('version', row.master_version).maybeSingle(),
    supabase.from('jobs').select('company,title').eq('id', row.job_id).maybeSingle(),
    supabase.from('job_descriptions').select('description').eq('job_id', row.job_id).maybeSingle(),
  ])
  if (!master) return fail('Could not check this edit.')
  const facts = checkFacts({
    doc,
    master: master.doc as MasterDoc,
    job: job || {},
    description: desc?.description || '',
    requirements: (row.requirements as Requirement[] | null) || null,
  })

  const stamp = now()
  const { data: saved, error } = await supabase
    .from('resume_drafts')
    .update({
      doc,
      fact_flags: [...facts.hard, ...facts.soft],
      status: 'draft',
      approved_at: null,
      edited_at: stamp,
      updated_at: stamp,
      requirements_requested_at: (row.requirements as Requirement[] | null)?.length ? stamp : null,
    })
    .eq('id', id)
    .eq('updated_at', row.updated_at)
    .select('id')
  if (error) return fail('Could not save this edit.')
  if (!saved?.length) return fail('This draft changed. Reload and try again.')
  return ok()
}

/**
 * Job boards. The browser cannot write board columns: these three go through
 * definer functions that act on the signed-in user only (migration 0014).
 * Error text is never passed on, since it can name tables and columns.
 */
export async function addCompany(form: FormData) {
  const { supabase } = await requireOwner()
  const name = String(form.get('name') || '').trim()
  const domain =
    String(form.get('domain') || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') || null
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  if (!slug) return fail('Enter a company name.')
  const { error } = await supabase.rpc('add_company', { p_slug: slug, p_name: name, p_domain: domain })
  return error ? fail('Could not add that company.') : ok()
}

export async function decideBoard(slug: string, kind: string, token: string, accept: boolean) {
  const { supabase } = await requireOwner()
  const { error } = await supabase.rpc('decide_board_candidate', { p_slug: slug, p_kind: kind, p_token: token, p_accept: accept })
  return error ? fail('Could not save that answer.') : ok()
}

export async function setCompanyWatch(slug: string, watch: boolean) {
  const { supabase } = await requireOwner()
  const { error } = await supabase.rpc('set_company_watch', { p_slug: slug, p_watch: watch })
  return error ? fail('Could not change that company.') : ok()
}

/** Asks the draft worker for one job, backlog or not. Hers only. */
export async function requestDraft(id: string) {
  const { supabase, primary } = await requireOwner()
  if (!primary) return fail('Drafts are not set up for this account.')
  const { error } = await supabase.from('jobs').update({ draft_requested_at: now(), updated_at: now() }).eq('id', id)
  return error ? fail('Could not ask for a draft.') : ok()
}

/**
 * Application answers. Same rules as the resume drafts: nothing is sent, the
 * browser session carries every write (so row level security and the column
 * grants apply), and every message is a fixed string, because a draft, a form
 * label and a saved answer are personal data and a database error may quote them.
 * Nothing from a draft or the answers bank is ever logged here.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ANSWER = 5000
const MAX_COVER = 6000

/** The signed-in session, only if it is hers. */
async function primarySession() {
  const { supabase, primary } = await requireOwner()
  return primary ? supabase : null
}

/** One saved answer. An empty value removes it. */
export async function saveBankValue(key: string, value: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Saved answers are not set up for this account.')
  const v = cleanBankValue(String(key), String(value ?? ''))
  if (!v.ok) {
    const msg: Record<string, string> = {
      too_long: 'That is too long.',
      yes_or_no: 'Answer yes or no.',
      https_only: 'Use a link that starts with https://.',
    }
    return fail(msg[v.code] || 'That is not a saved answer.')
  }
  if (!v.value) {
    const { error } = await supabase.from('answer_bank').delete().eq('key', key)
    return error ? fail('Could not save that.') : ok()
  }
  // Update first, then insert: an upsert would also write the key column, which the browser may not.
  const stamp = now()
  const { data: updated, error } = await supabase
    .from('answer_bank')
    .update({ value: v.value, updated_at: stamp })
    .eq('key', key)
    .select('key')
  if (error) return fail('Could not save that.')
  if (!updated?.length) {
    const { error: insertError } = await supabase.from('answer_bank').insert({ key, value: v.value, updated_at: stamp })
    if (insertError) return fail('Could not save that.')
  }
  return ok()
}

/**
 * Questions pasted from the real form. Checked here so a bad paste is refused at
 * once, and parsed again by the worker, which never trusts that this ran. The text
 * is never echoed back or logged.
 */
export async function submitPastedQuestions(formId: string, text: string, mode: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Forms are not set up for this account.')
  if (!UUID.test(String(formId))) return fail('Unknown form.')
  if (mode !== 'replace' && mode !== 'add') return fail('Unknown mode.')
  const parsed = parsePasted(String(text ?? ''))
  if (!parsed.ok) {
    const msg: Record<string, string> = {
      empty: 'Paste the questions first.',
      too_long: 'That is too long. Paste a page at a time.',
      no_text: 'That does not look like questions.',
      no_questions: 'No questions found. Put each question on its own line.',
    }
    return fail(msg[parsed.code] || 'That paste could not be used.')
  }
  const { data: saved, error } = await supabase
    .from('application_forms')
    .update({
      pasted_text: String(text).slice(0, 20000),
      paste_mode: mode,
      status: 'queued',
      ...(mode === 'replace' ? { source: 'paste' } : {}),
      reason: null,
      updated_at: now(),
    })
    .eq('id', formId)
    .in('status', ['read', 'needs_paste', 'failed', 'skipped', 'queued'])
    .select('id')
  if (error || !saved?.length) return fail('Could not save the questions.')
  return ok()
}

/** "Read the form again". The next worker run picks it up. */
export async function requestFormReread(formId: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Forms are not set up for this account.')
  if (!UUID.test(String(formId))) return fail('Unknown form.')
  const stamp = now()
  const { data: saved, error } = await supabase
    .from('application_forms')
    .update({ reread_requested_at: stamp, status: 'queued', updated_at: stamp })
    .eq('id', formId)
    .in('status', ['read', 'needs_paste', 'failed', 'skipped'])
    .select('id')
  if (error || !saved?.length) return fail('Could not ask for another read.')
  return ok()
}

/** Her own wording for one question. Flagged by the same fact check, never blocked. */
export async function editAnswer(draftId: string, qId: string, text: string, optionIds: string[] = []) {
  const supabase = await primarySession()
  if (!supabase) return fail('Answers are not set up for this account.')
  if (!UUID.test(String(draftId)) || !/^q_[0-9a-f]{8}(_\d)?$/.test(String(qId))) return fail('Unknown question.')
  const value = cleanBlock(String(text ?? ''), MAX_ANSWER + 1)
  if (value.length > MAX_ANSWER) return fail('That is too long.')

  const { data: row, error: readError } = await supabase
    .from('application_drafts')
    .select('id,job_id,edits,fact_flags,master_version,status,updated_at')
    .eq('id', draftId)
    .maybeSingle()
  if (readError || !row) return fail('That draft no longer exists.')
  if (row.status !== 'draft') return fail('This draft cannot be edited now.')
  const { data: formRow } = await supabase.from('application_forms').select('form').eq('job_id', row.job_id).maybeSingle()
  const q = (formRow?.form as Form | null)?.questions.find((x) => x.id === qId)
  if (!q) return fail('Unknown question.')
  if (q.kind === 'file') return fail('Attach this on the application itself.')

  const selectKind = q.kind === 'single_select' || q.kind === 'multi_select'
  const ids = Array.isArray(optionIds) ? optionIds.map(String) : []
  if (ids.some((id) => !q.options.some((o) => o.id === id)) || (q.kind === 'single_select' && ids.length > 1)) return fail('Pick from the choices on the form.')
  if (!selectKind && ids.length) return fail('Pick from the choices on the form.')

  const edits = { ...((row.edits as Record<string, unknown>) || {}) }
  const flagRef = `a.${qId}`
  let flags = ((row.fact_flags as { code: string; ref: string; token: string }[] | null) || []).filter((f) => f.ref !== flagRef)
  if (!value && !ids.length) {
    delete edits[qId] // empty reverts to the drafted answer
  } else if (ids.length) {
    edits[qId] = { option_ids: ids }
  } else {
    edits[qId] = { text: value }
    const [{ data: master }, { data: job }, { data: desc }] = await Promise.all([
      supabase.from('master_cv').select('doc').eq('version', row.master_version).maybeSingle(),
      supabase.from('jobs').select('company,title').eq('id', row.job_id).maybeSingle(),
      supabase.from('job_descriptions').select('description').eq('job_id', row.job_id).maybeSingle(),
    ])
    if (!master) return fail('Could not check this edit.')
    const soft = checkEditedText({ text: value, label: q.label, master: master.doc, job: job || {}, description: desc?.description || '', charLimit: q.char_limit || 0 })
    flags = [...flags, ...soft.map((f: { code: string; token: string }) => ({ code: f.code, ref: flagRef, token: f.token }))]
  }

  const stamp = now()
  const { data: saved, error } = await supabase
    .from('application_drafts')
    .update({ edits, fact_flags: flags, edited_at: stamp, updated_at: stamp })
    .eq('id', draftId)
    .eq('updated_at', row.updated_at)
    .eq('status', 'draft')
    .select('id')
  if (error) return fail('Could not save this edit.')
  if (!saved?.length) return fail('This draft changed. Reload and try again.')
  return ok()
}

/** Her own cover letter text. Plain text only: it is rendered as text nodes. */
export async function editCoverLetter(draftId: string, text: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Answers are not set up for this account.')
  if (!UUID.test(String(draftId))) return fail('Unknown draft.')
  const value = cleanBlock(String(text ?? ''), MAX_COVER + 1)
  if (!value) return fail('This cannot be empty.')
  if (value.length > MAX_COVER) return fail('That is too long.')
  const { data: row, error: readError } = await supabase
    .from('application_drafts')
    .select('id,job_id,fact_flags,master_version,status,updated_at')
    .eq('id', draftId)
    .maybeSingle()
  if (readError || !row) return fail('That draft no longer exists.')
  if (row.status !== 'draft') return fail('This draft cannot be edited now.')
  const [{ data: master }, { data: job }, { data: desc }] = await Promise.all([
    supabase.from('master_cv').select('doc').eq('version', row.master_version).maybeSingle(),
    supabase.from('jobs').select('company,title').eq('id', row.job_id).maybeSingle(),
    supabase.from('job_descriptions').select('description').eq('job_id', row.job_id).maybeSingle(),
  ])
  if (!master) return fail('Could not check this edit.')
  const soft = checkEditedText({ text: value, master: master.doc, job: job || {}, description: desc?.description || '' })
  const flags = [
    ...((row.fact_flags as { code: string; ref: string; token: string }[] | null) || []).filter((f) => !String(f.ref).startsWith('cover.')),
    ...soft.map((f: { code: string; token: string }) => ({ code: f.code, ref: 'cover.edit', token: f.token })),
  ]
  const stamp = now()
  const { data: saved, error } = await supabase
    .from('application_drafts')
    .update({ cover_text: value, fact_flags: flags, edited_at: stamp, updated_at: stamp })
    .eq('id', draftId)
    .eq('updated_at', row.updated_at)
    .eq('status', 'draft')
    .select('id')
  if (error) return fail('Could not save this edit.')
  if (!saved?.length) return fail('This draft changed. Reload and try again.')
  return ok()
}

/** "Draft a cover letter": the next worker run writes one and leaves the answers alone. */
export async function requestCoverLetter(draftId: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Answers are not set up for this account.')
  if (!UUID.test(String(draftId))) return fail('Unknown draft.')
  const stamp = now()
  const { data: saved, error } = await supabase
    .from('application_drafts')
    .update({ cover_requested_at: stamp, status: 'queued', updated_at: stamp })
    .eq('id', draftId)
    .in('status', ['draft', 'skipped', 'failed'])
    .select('id')
  if (error || !saved?.length) return fail('Could not ask for a cover letter.')
  return ok()
}

/** "Draft again": the next worker run replaces the answers. The page confirms first when she has edits. */
export async function redraftAnswers(draftId: string) {
  const supabase = await primarySession()
  if (!supabase) return fail('Answers are not set up for this account.')
  if (!UUID.test(String(draftId))) return fail('Unknown draft.')
  const stamp = now()
  const { data: saved, error } = await supabase
    .from('application_drafts')
    .update({ status: 'queued', cover_requested_at: null, updated_at: stamp })
    .eq('id', draftId)
    .in('status', ['draft', 'skipped', 'failed', 'discarded'])
    .select('id')
  if (error || !saved?.length) return fail('Could not queue this draft.')
  return ok()
}
