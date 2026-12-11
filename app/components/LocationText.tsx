'use client'

import { useId, useState } from 'react'

const MAX_CHARS = 120
const MAX_ITEMS = 8

/**
 * A job location. Long country lists are clamped to two lines, or summarised
 * ("Germany and 212 more") when Germany is on the list, with a toggle for the
 * full text. Short locations print as plain text.
 */
export function LocationText({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const items = text.split(',').map((s) => s.trim()).filter(Boolean)
  const long = text.length > MAX_CHARS || items.length > MAX_ITEMS
  if (!long) return <>{text}</>
  const hasGermany = items.some((s) => /^germany\b/i.test(s))
  const summary = hasGermany ? `Germany and ${items.length - 1} more` : null
  return (
    <>
      <span id={id} className={open || summary ? 'loc-text' : 'loc-text loc-clamp'}>
        {open || !summary ? text : summary}
      </span>{' '}
      <button type="button" className="loc-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {open ? 'Show less' : 'Show all'}
      </button>
    </>
  )
}
