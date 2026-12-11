import type { Owner } from './supabase'

/**
 * Signed URLs for the private avatar and post-preview buckets.
 *
 * Company logos live in a public bucket because they are brand assets. A
 * person's photograph is not, so these are minted server-side from her session
 * and expire within the hour.
 *
 * Signing is a round trip, so URLs are kept in memory for 50 minutes (they
 * live for 60). The cache is keyed by user id and only used for the primary
 * owner: those buckets are readable by her alone (migration 0012), so a URL is
 * never handed to anyone it was not minted for. Anyone else is always signed
 * fresh, under their own session, and nothing of theirs is stored.
 */
const TTL_MS = 50 * 60_000
const urls = new Map<string, { url: string; exp: number }>()

type Ids = Iterable<string | null | undefined> | Promise<Iterable<string | null | undefined>>

async function sign(owner: Owner, bucket: string, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const wanted = [...new Set(paths.filter(Boolean))]
  if (!wanted.length) return out

  const useCache = owner.primary && !!owner.userId
  const key = (path: string) => `${owner.userId}|${bucket}/${path}`
  const now = Date.now()
  const missing: string[] = []
  for (const path of wanted) {
    const hit = useCache ? urls.get(key(path)) : undefined
    if (hit && hit.exp > now) out.set(path, hit.url)
    else missing.push(path)
  }
  if (!missing.length) return out

  const { data, error } = await owner.supabase.storage.from(bucket).createSignedUrls(missing, 3600)
  if (error || !data) return out

  for (const row of data) {
    if (!row.signedUrl || !row.path) continue
    out.set(row.path, row.signedUrl)
    if (useCache) urls.set(key(row.path), { url: row.signedUrl, exp: now + TTL_MS })
  }
  return out
}

/**
 * person id -> signed photo URL. Pass the ids on screen (or a promise of them,
 * so the people query can run alongside the page's own query) and only those
 * are signed; without ids, everyone with a photo is.
 */
export async function peopleAvatars(owner: Owner, ids?: Ids): Promise<Map<string, string>> {
  const { data } = await owner.supabase
    .from('people')
    .select('id,avatar_path')
    .not('avatar_path', 'is', null)
  let rows = (data as { id: string; avatar_path: string }[]) || []
  if (ids) {
    const shown = new Set(await ids)
    rows = rows.filter((r) => shown.has(r.id))
  }
  const signed = await sign(owner, 'avatars', rows.map((r) => r.avatar_path))

  const byPerson = new Map<string, string>()
  for (const r of rows) {
    const url = signed.get(r.avatar_path)
    if (url) byPerson.set(r.id, url)
  }
  return byPerson
}

/** Signed preview URLs for posts, keyed by post id. Same `ids` rule as peopleAvatars. */
export async function postPreviews(owner: Owner, ids?: Ids): Promise<Map<string, string>> {
  const { data } = await owner.supabase
    .from('posts')
    .select('id,preview_path')
    .not('preview_path', 'is', null)
  let rows = (data as { id: string; preview_path: string }[]) || []
  if (ids) {
    const shown = new Set(await ids)
    rows = rows.filter((r) => shown.has(r.id))
  }
  if (!rows.length) return new Map()

  const signed = await sign(owner, 'posts', rows.map((r) => r.preview_path))
  const out = new Map<string, string>()
  for (const r of rows) {
    const url = signed.get(r.preview_path)
    if (url) out.set(r.id, url)
  }
  return out
}
