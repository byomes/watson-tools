import { NextResponse } from 'next/server'
import { requireSmsSession } from '@/lib/smsAuth'
import { watsonFetch } from '@/lib/watson'

export async function GET(req: Request) {
  if (!(await requireSmsSession())) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }
  const res = await watsonFetch(`/api/sms/gif/search${new URL(req.url).search}`, {
    headers: { 'X-Watson-Key': process.env.SMS_APP_API_KEY ?? '' },
  })
  return NextResponse.json(await res.json().catch(() => ({ error: 'GIF search failed' })), { status: res.status })
}
