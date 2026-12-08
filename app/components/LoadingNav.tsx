'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

type Item = { href: string; label: string; icon: ReactNode }

/**
 * Static stand-in for NavBar while a page streams in, so the sidebar and tab
 * bar do not vanish between a click and the response. Active item comes from
 * the URL, which is already the new one while loading.
 */
export function LoadingNav({ groups, tabs }: { groups: { name: string; links: Item[] }[]; tabs: Item[] }) {
  const path = usePathname()
  const cur = (href: string) => (href === path ? 'page' : undefined)
  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-head">
          <Link href="/" className="brand">Jobhunt</Link>
        </div>
        <nav aria-label="Sections" className="side-nav">
          {groups.map((g) => (
            <div key={g.name}>
              <div className="side-group">{g.name}</div>
              {g.links.map((l) => (
                <Link key={l.href} href={l.href} className="navlink" aria-current={cur(l.href)}>
                  {l.icon}
                  {l.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <nav className="tabbar" aria-label="Main">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className="tab" aria-current={cur(t.href)}>
            <span className="tab-icon">{t.icon}</span>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  )
}
