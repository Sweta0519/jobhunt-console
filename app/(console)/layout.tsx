import { NavBar } from '../components/ui'

/**
 * The console shell. The nav lives here so it persists across client
 * navigation and only <main> swaps. NavBar runs requireOwner(), but this
 * layout is not re-run on every navigation, so each page still calls
 * requireOwner() itself.
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavBar />
      {children}
    </>
  )
}
