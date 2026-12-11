import { SkeletonHead, SkeletonCards, SkeletonTabs } from '../../components/Skeleton'

export default function Loading() {
  return (
    <main className="shell" aria-busy="true" aria-label="Loading">
      <SkeletonHead />
      <SkeletonTabs n={3} />
      <div className="toolbar" aria-hidden="true">
        <div className="skeleton skeleton-line" style={{ width: 96, height: 30 }} />
        <div className="skeleton skeleton-line" style={{ width: 120, height: 30 }} />
      </div>
      <SkeletonCards n={4} />
    </main>
  )
}
