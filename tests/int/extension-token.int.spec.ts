import { beforeAll, describe, expect, it } from 'vitest'

import { createExtensionToken, extensionRedirect, extensionStrategy, readExtensionToken } from '@/auth/extension'
import { roleForEmail } from '@/auth/google'

const ID = 'abcdefghijklmnopabcdefghijklmnop'

describe('browser extension sign-in', () => {
  beforeAll(() => {
    process.env.PAYLOAD_SECRET = 'test-secret'
    delete process.env.EXTENSION_IDS
  })

  it('round-trips a token and rejects tampering and expiry', () => {
    const { token } = createExtensionToken(42)
    expect(readExtensionToken(token)?.uid).toBe(42)
    const [p, data, sig] = token.split('.')
    const forged = Buffer.from(JSON.stringify({ uid: 1, exp: 9e9 })).toString('base64url')
    expect(readExtensionToken(`${p}.${forged}.${sig}`)).toBeNull()
    expect(readExtensionToken(`${p}.${data}.x${sig.slice(1)}`)).toBeNull()
    expect(readExtensionToken(createExtensionToken(42, -1).token)).toBeNull()
    expect(readExtensionToken('JWT abc')).toBeNull()
  })

  it('a token signed with another secret is refused', () => {
    const { token } = createExtensionToken(7)
    process.env.PAYLOAD_SECRET = 'other'
    expect(readExtensionToken(token)).toBeNull()
    process.env.PAYLOAD_SECRET = 'test-secret'
  })

  it('only sends tokens to chromiumapp.org addresses of allowed extensions', () => {
    expect(extensionRedirect(`https://${ID}.chromiumapp.org/`)).toBeTruthy()
    expect(extensionRedirect(`https://${ID}.chromiumapp.org.evil.com/`)).toBeNull()
    expect(extensionRedirect('https://evil.com/')).toBeNull()
    process.env.EXTENSION_IDS = 'pppppppppppppppppppppppppppppppp'
    expect(extensionRedirect(`https://${ID}.chromiumapp.org/`)).toBeNull()
    delete process.env.EXTENSION_IDS
  })

  it('the auth strategy signs the bearer in as that user', async () => {
    const { token } = createExtensionToken(5)
    const payload: any = { findByID: async ({ id }: any) => (id === 5 ? { id: 5, email: 'a@ppp.group' } : null) }
    const ok = await extensionStrategy.authenticate({ headers: new Headers({ authorization: `Bearer ${token}` }), payload })
    expect(ok.user).toMatchObject({ id: 5, collection: 'users' })
    const none = await extensionStrategy.authenticate({ headers: new Headers(), payload })
    expect(none.user).toBeNull()
  })

  it('Google sign-ins become members unless listed as admins', () => {
    delete process.env.GOOGLE_ADMIN_EMAILS
    expect(roleForEmail('a@ppp.group')).toBe('member')
    process.env.GOOGLE_ADMIN_EMAILS = 'Boss@ppp.group'
    expect(roleForEmail('boss@ppp.group')).toBe('admin')
    expect(roleForEmail('a@ppp.group')).toBe('member')
    expect(roleForEmail('a@ohmy.se')).toBe('member')
    delete process.env.GOOGLE_ADMIN_EMAILS
  })
})
