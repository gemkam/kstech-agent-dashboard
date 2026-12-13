import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Daily ping (Vercel cron, see vercel.json) so the free Supabase project
// never pauses from inactivity. It runs one tiny read on the database.
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(request) {
  // If CRON_SECRET is set in Vercel, only Vercel cron may call this.
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )

  const started = Date.now()
  try {
    // A real database query counts as activity, even if row security returns no rows.
    const { error } = await supabase.from('candidates').select('id').limit(1)
    const ms = Date.now() - started
    // A Postgres error code (e.g. 42501 permission denied) means the database
    // itself answered, so it is awake. Only errors without a code mean it is down.
    if (error && !error.code) {
      console.warn('[keepalive] database answered with an error', error.message)
      return NextResponse.json({ ok: false, ms, error: error.message }, { status: 502 })
    }
    console.log(`[keepalive] database awake (${ms} ms)`)
    return NextResponse.json({ ok: true, ms, at: new Date().toISOString() })
  } catch (e) {
    console.error('[keepalive] database not reachable', e?.message)
    return NextResponse.json({ ok: false, error: e?.message || 'unreachable' }, { status: 503 })
  }
}
