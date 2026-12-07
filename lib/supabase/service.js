import { createClient as createSb } from '@supabase/supabase-js'

// Server-only client for background jobs (the email send queue). Needs SUPABASE_SERVICE_ROLE_KEY in Vercel.
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createSb(process.env.NEXT_PUBLIC_SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
