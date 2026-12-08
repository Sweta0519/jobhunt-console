import { ICONS } from './components/ui'
import { LoadingNav } from './components/LoadingNav'

const L = (href: string, label: string, icon: string) => ({ href, label, icon: ICONS[icon] })

const groups = [
  { name: 'Daily', links: [L('/', 'Today', 'today'), L('/approvals', 'Approvals', 'approvals'), L('/questions', 'Questions', 'questions')] },
  { name: 'Search', links: [L('/jobs', 'Jobs', 'jobs'), L('/companies', 'Companies', 'companies'), L('/resumes', 'Resumes', 'resumes')] },
  { name: 'Network', links: [L('/outreach', 'Outreach', 'outreach'), L('/posts', 'Posts', 'posts'), L('/record', 'Record', 'record')] },
]
const tabs = [L('/', 'Today', 'today'), L('/approvals', 'Approvals', 'approvals'), L('/jobs', 'Jobs', 'jobs'), L('/resumes', 'Resumes', 'resumes')]

export default function Loading() {
  return (
    <>
      <LoadingNav groups={groups} tabs={tabs} />
      <main className="shell" aria-busy="true" aria-label="Loading">
        <div className="page-head">
          <div className="skeleton skeleton-title" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card">
            <div className="skeleton skeleton-line" style={{ width: '45%' }} />
            <div className="skeleton skeleton-line" style={{ width: '80%', marginTop: 10 }} />
          </div>
        ))}
      </main>
    </>
  )
}
