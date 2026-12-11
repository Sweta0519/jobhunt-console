import type { DB } from '../lib/supabase'
import type { Note } from './BellMenu'

/**
 * Unread notifications for the bell, fetched once by the console layout and
 * shared by both bell spots (top bar on mobile, sidebar on desktop).
 *
 * Two severities, kept apart in the menu: `action` is waiting on her, `news` is
 * something that happened. Only `action` drives the count on the bell, so the
 * badge always means "there is something to do", not "something occurred".
 */
export async function loadNotes(supabase: DB): Promise<Note[]> {
  const { data } = await supabase
    .from('notifications')
    .select('id,kind,severity,title,body,url,created_at,read_at')
    .is('read_at', null)
    .order('created_at', { ascending: false })
    .limit(30)

  return (data as Note[]) || []
}
