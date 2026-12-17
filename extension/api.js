import { DEFAULT_SERVER } from './config.js'

/** Library address: managed policy (Google Admin) > own setting > default. */
export async function serverUrl() {
  try {
    const m = await chrome.storage.managed.get('serverUrl')
    if (m?.serverUrl) return m.serverUrl.replace(/\/+$/, '')
  } catch {}
  const { serverUrl } = await chrome.storage.local.get('serverUrl')
  return (serverUrl || DEFAULT_SERVER).replace(/\/+$/, '')
}

export async function session() {
  const { token, exp, email } = await chrome.storage.local.get(['token', 'exp', 'email'])
  if (token && exp && exp * 1000 > Date.now() + 60_000) return { token, email }
  return null
}

async function store(token, exp, email) {
  await chrome.storage.local.set({ token, exp: Number(exp), email: email || '' })
  return { token, email }
}

export async function signOut() {
  await chrome.storage.local.remove(['token', 'exp', 'email'])
  try {
    await chrome.identity.clearAllCachedAuthTokens()
  } catch {}
}

/**
 * Silent sign-in with the Google account the Chrome profile is signed in with.
 * Needs the oauth2.client_id in the manifest (Chrome only). Returns null when not possible.
 */
async function googleProfileSignIn(interactive) {
  if (!chrome.identity?.getAuthToken) return null
  const id = chrome.runtime.getManifest().oauth2?.client_id ?? ''
  if (!id || id.startsWith('__')) return null
  let accessToken
  try {
    const r = await chrome.identity.getAuthToken({ interactive })
    accessToken = typeof r === 'string' ? r : r?.token
  } catch {
    return null
  }
  if (!accessToken) return null
  const res = await fetch(`${await serverUrl()}/api/auth/extension/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken }),
  })
  // Hand the Google token back so a later call asks Google again rather than reusing it.
  chrome.identity.removeCachedAuthToken({ token: accessToken }).catch(() => {})
  const out = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 403) throw new Error(out.error || 'This Google account is not allowed')
    return null
  }
  return store(out.token, out.exp, out.user?.email)
}

/** Sign-in window: reuses the browser's library session, or lets the person sign in there. */
async function windowSignIn() {
  const redirect = chrome.identity.getRedirectURL()
  const url = `${await serverUrl()}/api/auth/extension/start?redirect_uri=${encodeURIComponent(redirect)}`
  const back = await chrome.identity.launchWebAuthFlow({ url, interactive: true })
  const p = new URLSearchParams(new URL(back).hash.slice(1))
  if (!p.get('token')) throw new Error('Sign-in did not finish')
  return store(p.get('token'), p.get('exp'), p.get('email'))
}

/**
 * Returns a session, signing in if needed. Silent first (Chrome profile account), then a
 * one-time Google consent, then the sign-in window. `interactive: false` only tries the silent route.
 */
export async function ensureSession({ interactive = true } = {}) {
  const s = await session()
  if (s) return s
  const silent = await googleProfileSignIn(false)
  if (silent || !interactive) return silent
  return (await googleProfileSignIn(true)) || windowSignIn()
}

/** Authenticated call to the library; signs in again once if the token was refused. */
export async function api(path, init = {}, retried = false) {
  const s = await ensureSession()
  if (!s) throw new Error('Not signed in')
  const res = await fetch(`${await serverUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}), Authorization: `Bearer ${s.token}` },
  })
  if (res.status === 401 && !retried) {
    await chrome.storage.local.remove(['token', 'exp'])
    return api(path, init, true)
  }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || `The library answered ${res.status}`)
  return out
}

export async function boards() {
  const { boards = [] } = await api('/api/boards/overview')
  // Show nested boards as "Parent / Child".
  const byId = new Map(boards.map((b) => [b.id, b]))
  const label = (b, depth = 0) => (b.parent && byId.get(b.parent) && depth < 5 ? `${label(byId.get(b.parent), depth + 1)} / ${b.name}` : b.name)
  return boards.map((b) => ({ id: b.id, name: label(b) })).sort((a, b) => a.name.localeCompare(b.name))
}
