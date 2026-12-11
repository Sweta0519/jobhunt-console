'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PendingLink } from './PendingLink'
import { ThemeToggle } from './ThemeToggle'

type Item = { href: string; label: string; icon: ReactNode; tabIcon: ReactNode }

/**
 * Client half of the navigation. The server part decides which links exist and
 * fetches the data; this part only knows the URL, so the active item follows
 * the click without the shared layout having to render again.
 */
export function NavLinks({
  groups,
  tabs,
  sheet,
  settings,
  waiting,
  moreIcon,
  brand,
  bellMobile,
  bellDesktop,
}: {
  groups: { name: string; links: Item[] }[]
  tabs: Item[]
  sheet: Item[]
  settings: Item
  waiting: number
  moreIcon: ReactNode
  brand: ReactNode
  bellMobile: ReactNode
  bellDesktop: ReactNode
}) {
  const path = usePathname()
  // A section owns its detail pages: /jobs, /companies/acme, /resumes/answers.
  const on = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'))
  const cur = (href: string) => (on(href) ? 'page' : undefined)
  const moreActive = sheet.some((l) => on(l.href))

  // The shared layout stays mounted, so the More sheet has to close itself on a click.
  const more = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    more.current?.removeAttribute('open')
  }, [path])

  const count = (href: string) =>
    href === '/approvals' && waiting > 0 ? <span className="count num">{waiting}</span> : null

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            {brand}
            Jobhunt
          </Link>
          <span className="bell-mobile">{bellMobile}</span>
        </div>
      </header>

      <aside className="sidebar">
        <div className="sidebar-head">
          <Link href="/" className="brand">
            {brand}
            Jobhunt
          </Link>
          <span className="bell-desktop">{bellDesktop}</span>
        </div>
        <nav aria-label="Sections" className="side-nav">
          {groups.map((g) => (
            <div key={g.name}>
              <div className="side-group">{g.name}</div>
              {g.links.map((l) => (
                <PendingLink key={l.href} href={l.href} prefetch className="navlink" aria-current={cur(l.href)}>
                  {l.icon}
                  {l.label}
                  {count(l.href)}
                </PendingLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <PendingLink href={settings.href} prefetch className="navlink" aria-current={cur(settings.href)}>
            {settings.icon}
            {settings.label}
          </PendingLink>
          <ThemeToggle />
        </div>
      </aside>

      <nav className="tabbar" aria-label="Main">
        {tabs.map((t) => (
          <PendingLink key={t.href} href={t.href} prefetch className="tab" aria-current={cur(t.href)}>
            <span className="tab-icon">
              {t.tabIcon}
              {count(t.href)}
            </span>
            {t.label}
          </PendingLink>
        ))}
        <details ref={more} className="tab-more">
          <summary className={`tab${moreActive ? ' is-active' : ''}`}>
            <span className="tab-icon">{moreIcon}</span>
            More
          </summary>
          <div className="more-sheet">
            {sheet.map((l) => (
              <PendingLink key={l.href} href={l.href} prefetch className="navlink" aria-current={cur(l.href)}>
                {l.icon}
                {l.label}
              </PendingLink>
            ))}
            <ThemeToggle />
          </div>
        </details>
      </nav>
    </>
  )
}
