/** Building blocks for loading.tsx files, shaped like the pages they stand in for. */

export function SkeletonHead({ desc = true }: { desc?: boolean }) {
  return (
    <header className="page-head">
      <div className="skeleton skeleton-title" />
      {desc && <div className="skeleton skeleton-line" style={{ width: '60%', marginTop: 12 }} />}
    </header>
  )
}

export function SkeletonCards({ n = 3 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card">
          <div className="skeleton skeleton-line" style={{ width: '45%' }} />
          <div className="skeleton skeleton-line" style={{ width: '80%', marginTop: 10 }} />
          <div className="skeleton skeleton-line" style={{ width: '30%', marginTop: 10 }} />
        </div>
      ))}
    </>
  )
}

export function SkeletonTabs({ n = 3 }: { n?: number }) {
  return (
    <div className="vtabs" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="vtab">
          <span className="skeleton skeleton-line" style={{ width: 64 }} />
        </div>
      ))}
    </div>
  )
}

export function SkeletonSectionTitle() {
  return <div className="skeleton skeleton-line" style={{ width: 120, height: 18, margin: '24px 0 12px' }} />
}
