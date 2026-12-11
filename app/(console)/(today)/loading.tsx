import { SkeletonHead, SkeletonCards, SkeletonSectionTitle } from '../../components/Skeleton'

export default function Loading() {
  return (
    <main className="shell" aria-busy="true" aria-label="Loading">
      <SkeletonHead />
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="stat">
            <div className="skeleton skeleton-line" style={{ width: '50%' }} />
            <div className="skeleton skeleton-title" style={{ width: '30%' }} />
            <div className="skeleton skeleton-line" style={{ width: '70%' }} />
          </div>
        ))}
      </div>
      <SkeletonSectionTitle />
      <SkeletonCards n={2} />
    </main>
  )
}
