import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

// How long to wait for Supabase before giving up (ms).
const AUTH_TIMEOUT_MS = 6000

function unavailablePage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Temporarily unavailable</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f6f7f9; color: #111; }
  .box { max-width: 360px; padding: 28px; text-align: center; }
  h1 { font-size: 20px; margin: 0 0 10px; }
  p { color: #555; line-height: 1.5; margin: 0 0 20px; }
  a { display: inline-block; padding: 10px 18px; background: #111; color: #fff; border-radius: 8px; text-decoration: none; }
</style>
</head>
<body>
  <div class="box">
    <h1>Temporarily unavailable</h1>
    <p>The database is not responding right now. Please try again in a minute.</p>
    <a href="">Try again</a>
  </div>
</body>
</html>`
  return new NextResponse(html, {
    status: 503,
    headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '30', 'cache-control': 'no-store' },
  })
}

export async function middleware(request) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
      global: {
        // Abort each Supabase request that hangs, so the page never waits 25s.
        fetch: (url, options = {}) =>
          fetch(url, { ...options, signal: AbortSignal.timeout(AUTH_TIMEOUT_MS) }),
      },
    }
  )

  const path = request.nextUrl.pathname
  const isProtected = path.startsWith('/dashboard') || path.startsWith('/admin') || path.startsWith('/account')

  let user = null
  let authFailed = false
  try {
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('auth timeout')), AUTH_TIMEOUT_MS + 1000)),
    ])
    user = result?.data?.user ?? null
    const err = result?.error
    // A missing session is normal. Network or server errors mean Supabase is down.
    if (err && (err.status === undefined || err.status >= 500 || err.name === 'AuthRetryableFetchError')) {
      authFailed = true
    }
  } catch {
    authFailed = true
  }

  if (authFailed) {
    // Protected pages need Supabase, so show a clear message instead of hanging.
    if (isProtected) return unavailablePage()
    // Public pages (login, home) still load.
    return response
  }

  if (!user && isProtected) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }
  if (user && path === '/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }
  return response
}

export const config = {
  // Skip static files, the service worker and the app manifest.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
