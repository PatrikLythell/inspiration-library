import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { createExtensionToken, userForGoogleEmail } from '@/auth/extension'
import { allowedDomains } from '@/auth/google'

/** Client ids of the "Chrome extension" OAuth clients whose tokens we accept (comma separated). */
const extensionClients = () =>
  (process.env.GOOGLE_EXTENSION_CLIENT_ID ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/**
 * POST /api/auth/extension/google {accessToken}
 * Silent sign-in: the extension sends the Google access token of the Chrome profile's account
 * (chrome.identity.getAuthToken). Google confirms who it belongs to and which client it was issued to;
 * a verified email in an allowed domain gets an extension token back.
 */
export async function POST(req: Request) {
  const clients = extensionClients()
  if (!clients.length) return NextResponse.json({ error: 'Silent Google sign-in is not configured' }, { status: 404 })
  let accessToken = ''
  try {
    accessToken = String(((await req.json()) as any)?.accessToken ?? '')
  } catch {}
  if (!accessToken) return NextResponse.json({ error: 'accessToken required' }, { status: 400 })

  const info = await fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ access_token: accessToken }),
  })
  if (!info.ok) return NextResponse.json({ error: 'Google did not accept the sign-in' }, { status: 401 })
  const t = (await info.json()) as { aud?: string; azp?: string; email?: string; email_verified?: string | boolean }
  if (!clients.includes(String(t.aud ?? t.azp ?? ''))) {
    return NextResponse.json({ error: 'Token was not issued to this extension' }, { status: 401 })
  }
  const email = String(t.email ?? '').toLowerCase()
  if (!email || String(t.email_verified) !== 'true') {
    return NextResponse.json({ error: 'Google did not confirm your email' }, { status: 401 })
  }
  const domain = email.split('@')[1]
  if (!allowedDomains().includes(domain)) {
    return NextResponse.json({ error: `${domain} is not allowed in this library` }, { status: 403 })
  }

  const payload = await getPayload({ config })
  const user = await userForGoogleEmail(payload, email)
  const { token, exp } = createExtensionToken(user.id)
  return NextResponse.json({ token, exp, user: { email: user.email, role: user.role ?? 'admin' } })
}
