import { NextResponse, type NextRequest } from 'next/server'
import { handleGet, handlePost, makeRpc, MAX_BODY_BYTES } from '@/app/lib/drafts-ingest.mjs'

// Drafts-only ingest for the weekly cloud routine. Public to the proxy (the
// routine has no session); the database checks the token. Only the anon key is
// used here. Log status codes only: never a token, body or caption.

export const dynamic = 'force-dynamic'

function rpc() {
  return makeRpc(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
}

function reply(r: { status: number; body: object }, route: string) {
  console.log(`[drafts] ${route} -> ${r.status}`)
  return NextResponse.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
  // Refuse an oversized body before reading it.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return reply({ status: 413, body: { error: 'invalid', at: 'body', rule: 'max_64kb' } }, 'POST')
  }
  const raw = await request.text()
  const r = await handlePost({ authorization: request.headers.get('authorization'), raw }, rpc())
  return reply(r, 'POST')
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const r = await handleGet(
    { authorization: request.headers.get('authorization'), from: q.get('from') ?? '', to: q.get('to') ?? '' },
    rpc()
  )
  return reply(r, 'GET')
}
