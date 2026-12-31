import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

// Plain form post, not a page script: works on a page left open during an update,
// and always clears the login on this device even when Supabase is slow or down.
export async function POST(request) {
  try {
    await Promise.race([
      createClient().auth.signOut({ scope: 'local' }),
      new Promise((r) => setTimeout(r, 4000)),
    ])
  } catch { /* the cookies are cleared below anyway */ }
  const res = NextResponse.redirect(new URL('/login', request.url), 303)
  for (const c of cookies().getAll()) {
    if (c.name.startsWith('sb-')) res.cookies.set(c.name, '', { path: '/', maxAge: 0 })
  }
  res.headers.set('cache-control', 'no-store')
  return res
}
