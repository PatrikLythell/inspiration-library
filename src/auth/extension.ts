import { createHmac, timingSafeEqual } from 'crypto'
import type { AuthStrategy, Payload } from 'payload'

import { roleForEmail } from './google'

/**
 * Sign-in for the browser extension ("Save to inspiration bank").
 *
 * The extension gets a long-lived bearer token from one of two routes and sends it as
 * `Authorization: Bearer ilx.<data>.<sig>` on every call:
 * - /api/auth/extension/google: silent sign-in with the Google account of the Chrome profile
 *   (chrome.identity access token, checked with Google, domain must be in GOOGLE_ALLOWED_DOMAINS).
 * - /api/auth/extension/start: a sign-in window (launchWebAuthFlow) that reuses the browser's
 *   library session, or runs the normal Google / password sign-in first. Works in Edge, Arc, Brave.
 *
 * The token is an HMAC over {user id, expiry} with PAYLOAD_SECRET, so it needs no table.
 * Changing PAYLOAD_SECRET signs every extension out; deleting the user stops their token at once.
 */

const PREFIX = 'ilx'
export const EXTENSION_TOKEN_DAYS = 90

const secret = () => {
  const s = process.env.PAYLOAD_SECRET
  if (!s) throw new Error('PAYLOAD_SECRET is not set')
  return `extension-token:${s}`
}

const sign = (data: string) => createHmac('sha256', secret()).update(data).digest('base64url')

export function createExtensionToken(userId: number | string, days = EXTENSION_TOKEN_DAYS) {
  const exp = Math.floor(Date.now() / 1000) + days * 86400
  const data = Buffer.from(JSON.stringify({ uid: userId, exp })).toString('base64url')
  return { token: `${PREFIX}.${data}.${sign(data)}`, exp }
}

export function readExtensionToken(token: string | null | undefined): { uid: number | string; exp: number } | null {
  if (!token) return null
  const [prefix, data, sig] = token.split('.')
  if (prefix !== PREFIX || !data || !sig) return null
  const want = Buffer.from(sign(data))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const claims = JSON.parse(Buffer.from(data, 'base64url').toString())
    if (!claims?.uid || typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return null
    return claims
  } catch {
    return null
  }
}

/** Payload auth strategy: `Authorization: Bearer ilx.…` signs the request in as that user. */
export const extensionStrategy: AuthStrategy = {
  name: 'extension-token',
  authenticate: async ({ headers, payload }) => {
    const auth = headers.get('authorization') ?? ''
    const claims = readExtensionToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
    if (!claims) return { user: null }
    const user: any = await payload
      .findByID({ collection: 'users', id: claims.uid, depth: 0, overrideAccess: true, disableErrors: true })
      .catch(() => null)
    if (!user) return { user: null }
    user.collection = 'users'
    return { user }
  },
}

/** Chrome extension ids (32 letters a–p) allowed to receive tokens. Empty = any (for local testing). */
export const allowedExtensionIds = () =>
  (process.env.EXTENSION_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/** Only the extension's own launchWebAuthFlow address may receive a token. */
export function extensionRedirect(raw: string | null): string | null {
  if (!raw) return null
  const m = /^https:\/\/([a-p]{32})\.chromiumapp\.org\/[\w\-./]*$/.exec(raw)
  if (!m) return null
  const ids = allowedExtensionIds()
  if (ids.length && !ids.includes(m[1])) return null
  return raw
}

/** Finds or creates the library account for a verified Google email (same rule as the web sign-in). */
export async function userForGoogleEmail(payload: Payload, email: string) {
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (docs[0]) return docs[0] as any
  const { randomBytes } = await import('crypto')
  return (await payload.create({
    collection: 'users',
    data: { email, password: randomBytes(32).toString('base64url'), role: roleForEmail(email) } as any,
    overrideAccess: true,
  })) as any
}
