'use client'

import { CopyButton } from './ActionButton'
import { jobPrompt, type JobPromptFields } from '../lib/prompts'

/**
 * Copy prompt for one job. The prompt is built on click from a few small
 * fields, so a list of hundreds of cards does not ship hundreds of prompt
 * strings in the page.
 */
export function JobPromptButton({ job }: { job: JobPromptFields }) {
  return <CopyButton text={() => jobPrompt(job)} label="Copy prompt" />
}
