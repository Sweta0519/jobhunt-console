'use client'

import Link from 'next/link'
import { useLinkStatus } from 'next/link'
import type { ComponentProps } from 'react'

/** Renders a marker while the parent link's navigation is in flight; CSS keys off :has(.link-pending). */
function Pending() {
  const { pending } = useLinkStatus()
  return pending ? <span className="link-pending" aria-hidden="true" /> : null
}

export function PendingLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <Pending />
    </Link>
  )
}
