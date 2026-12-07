import { NextResponse } from 'next/server'
import { runSendQueue } from '@/app/actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// The database scheduler calls this every minute; it sends the emails whose time has come
export async function POST(req) {
  const key = req.headers.get('x-queue-key') || ''
  const r = await runSendQueue({ key })
  return NextResponse.json(r, { status: r.error ? 401 : 200 })
}
