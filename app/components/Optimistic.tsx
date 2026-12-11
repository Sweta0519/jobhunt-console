'use client'

import { useOptimistic, useState, useTransition } from 'react'

type Result = { ok: true } | { ok: false; message: string }

/**
 * The only two writes that answer before the server does. Both are cheap to
 * undo (a star, a skipped question), so the screen moves at once and rolls
 * back if the server says no. Approve, mark sent and job status are not here
 * on purpose: they wait for the server and the status badge.
 */

/** Save-for-desktop toggle. The label flips at once; an error puts it back. */
export function StarButton({
  starred,
  action,
}: {
  starred: boolean
  action: (next: boolean) => Promise<Result>
}) {
  const [shown, setShown] = useOptimistic(starred)
  const [, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setError(null)
          start(async () => {
            setShown(!shown)
            const res = await action(!shown)
            if (!res.ok) setError(res.message)
          })
        }}
      >
        {shown ? 'Unsave' : 'Save for desktop'}
      </button>
      {error && (
        <span className="badge fail" role="alert">
          <span aria-hidden="true">▲</span>
          {error}
        </span>
      )}
    </>
  )
}

/** Skip button. The button collapses at once; an error brings it back. */
export function SkipButton({
  action,
  children,
}: {
  action: () => Promise<Result>
  children: React.ReactNode
}) {
  const [gone, setGone] = useOptimistic(false)
  const [, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  return (
    <>
      <span className="collapse" data-gone={gone ? 'true' : undefined}>
        <span className="collapse-inner">
          <button
            type="button"
            className="btn"
            disabled={gone}
            onClick={() => {
              setError(null)
              start(async () => {
                setGone(true)
                const res = await action()
                if (!res.ok) setError(res.message)
              })
            }}
          >
            {children}
          </button>
        </span>
      </span>
      {error && (
        <span className="badge fail" role="alert">
          <span aria-hidden="true">▲</span>
          {error}
        </span>
      )}
    </>
  )
}
