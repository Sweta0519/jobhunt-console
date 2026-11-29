// Request handling for /api/drafts, kept free of Next so node --test can run it.
//
// The route never holds the service role key. It forwards the caller's token to
// two SECURITY DEFINER functions (0019_drafts_ingest.sql) with the anon key; the
// database decides whether the token is good. Nothing here logs a token, a body
// or a caption: the route logs status codes only.

export const MAX_BODY_BYTES = 64 * 1024;

/** Bearer token from the Authorization header, or null when absent or malformed. */
export function bearer(header) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header || '');
  return m ? m[1] : null;
}

/**
 * Map one RPC result ({ok, code, at, rule, post_date, ...}) to an HTTP answer.
 * @returns {{status:number, body:object}}
 */
export function mapResult(r) {
  if (!r || typeof r !== 'object') return { status: 502, body: { error: 'upstream' } };
  if (r.ok) return { status: 201, body: { created: r.created } };
  switch (r.code) {
    case 'auth': return { status: 401, body: {} };
    case 'cap': return { status: 429, body: { error: 'cap' } };
    case 'date_taken': return { status: 409, body: { error: 'date_taken', post_date: r.post_date } };
    case 'invalid': return { status: 400, body: { error: 'invalid', at: r.at, rule: r.rule } };
    default: return { status: 502, body: { error: 'upstream' } };
  }
}

/**
 * POST: create drafts.
 * @param {{authorization: string|null, raw: string}} req
 * @param {(fn: string, args: object) => Promise<{status:number, json:any}>} rpc
 */
export async function handlePost({ authorization, raw }, rpc) {
  const token = bearer(authorization);
  if (!token) return { status: 401, body: {} };
  if (Buffer.byteLength(raw || '', 'utf8') > MAX_BODY_BYTES) {
    return { status: 413, body: { error: 'invalid', at: 'body', rule: 'max_64kb' } };
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.posts)) {
    return { status: 400, body: { error: 'invalid', at: 'body', rule: 'json_posts_array' } };
  }
  const res = await rpc('ingest_drafts', { p_token: token, p_posts: parsed.posts });
  if (res.status !== 200) return { status: 502, body: { error: 'upstream' } };
  return mapResult(res.json);
}

/** GET ?from=&to=: the thin plan view. */
export async function handleGet({ authorization, from, to }, rpc) {
  const token = bearer(authorization);
  if (!token) return { status: 401, body: {} };
  // A real calendar date: 2026-13-45 has the shape but is not one.
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
    && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
  if (!isDate(from) || !isDate(to)) {
    return { status: 400, body: { error: 'invalid', at: 'from,to', rule: 'date_format' } };
  }
  const res = await rpc('plan_view', { p_token: token, p_from: from, p_to: to });
  if (res.status !== 200) return { status: 502, body: { error: 'upstream' } };
  const r = res.json;
  if (r && r.ok) return { status: 200, body: { posts: r.posts, recent: r.recent } };
  return mapResult(r);
}

/** anon-key RPC caller against PostgREST, schema jobhunt. */
export function makeRpc(url, anonKey, fetchImpl = fetch) {
  return async (fn, args) => {
    const res = await fetchImpl(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'jobhunt',
      },
      body: JSON.stringify(args),
    });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  };
}
