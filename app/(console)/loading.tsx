import { SkeletonHead, SkeletonCards } from '../components/Skeleton'

/** Generic fallback. Only <main> shows a skeleton; the nav lives in the layout and stays put. */
export default function Loading() {
  return (
    <main className="shell" aria-busy="true" aria-label="Loading">
      <SkeletonHead desc={false} />
      <SkeletonCards n={4} />
    </main>
  )
}
