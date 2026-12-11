import { SkeletonHead, SkeletonCards, SkeletonSectionTitle } from '../../components/Skeleton'

export default function Loading() {
  return (
    <main className="shell" aria-busy="true" aria-label="Loading">
      <SkeletonHead />
      <SkeletonSectionTitle />
      <SkeletonCards n={2} />
      <SkeletonSectionTitle />
      <SkeletonCards n={2} />
    </main>
  )
}
