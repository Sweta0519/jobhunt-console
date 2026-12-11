import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

export const SCHEMA = 'jobhunt'

/** The schema-bound client type, so query helpers do not fall back to `public`. */
export type DB = Awaited<ReturnType<typeof getSupabase>>

/**
 * Cookie-bound client. Every read goes through row level security as the signed
 * in user, so a missing policy fails closed rather than leaking.
 *
 * Only the anon key is ever used here. The service role key must never reach
 * this process: it bypasses RLS across the whole Supabase project.
 */
export async function getSupabase() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: SCHEMA },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // Called from a Server Component: middleware refreshes the session instead.
          }
        },
      },
    }
  )
}

/**
 * The second lock. Middleware redirects unauthenticated requests, but a
 * misconfigured matcher must never render data, so every console page runs
 * this too. A layout is not re-run on client navigation, so the layout is
 * never the only check: each page calls this itself.
 *
 * Deduplicated per request with cache(), so the layout and the page share one
 * pair of round trips. The proxy has already verified the session with
 * auth.getUser(); `is_me` runs as the signed in user and fails closed for a
 * missing or foreign session, so the second getUser() was only a duplicate.
 */
export const requireOwner = cache(async () => {
  const supabase = await getSupabase()

  // `allowed_user` is unreachable through the API by design, so ask the
  // security-definer function instead. auth.users is shared with her other
  // apps in this project; a stray account must not see this data.
  const [{ data: isMe, error }, { data: primary }, { data: { session } }] = await Promise.all([
    supabase.rpc('is_me'),
    supabase.rpc('is_primary'),
    supabase.auth.getSession(), // reads the cookie, no network
  ])
  if (error || !isMe) redirect('/login?denied=1')

  // The id is only ever a cache key (see avatars.ts), never a basis for access:
  // access was decided by is_me above, on the same token.
  return { supabase, primary: !!primary, userId: subOf(session?.access_token) }
})

export type Owner = Awaited<ReturnType<typeof requireOwner>>

/** The `sub` claim of a JWT, or null. Not a verification; see the note above. */
function subOf(token: string | undefined): string | null {
  try {
    const part = token?.split('.')[1]
    if (!part) return null
    const sub = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')).sub
    return typeof sub === 'string' ? sub : null
  } catch {
    return null
  }
}
