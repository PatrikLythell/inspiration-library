import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { createExtensionToken, extensionRedirect } from '@/auth/extension'
import { googleEnabled, siteURL } from '@/auth/google'

/**
 * GET /api/auth/extension/start?redirect_uri=https://<extension id>.chromiumapp.org/
 * Opened by the extension in a sign-in window (chrome.identity.launchWebAuthFlow). If the browser
 * already has a library session, the window closes at once with a token. Otherwise the person signs in
 * (Google, or email + password for guests) and comes back here.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const redirect = extensionRedirect(url.searchParams.get('redirect_uri'))
  if (!redirect) return NextResponse.json({ error: 'Unknown extension' }, { status: 400 })

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: req.headers })
  if (!user) {
    const back = `/api/auth/extension/start?${url.searchParams.toString()}`
    const signIn = googleEnabled()
      ? `/api/auth/google?redirect=${encodeURIComponent(back)}`
      : `/admin/login?redirect=${encodeURIComponent(back)}`
    return NextResponse.redirect(`${siteURL(req)}${signIn}`)
  }
  const { token, exp } = createExtensionToken(user.id)
  const out = new URL(redirect)
  out.hash = new URLSearchParams({ token, exp: String(exp), email: String((user as any).email ?? '') }).toString()
  return NextResponse.redirect(out.toString())
}
