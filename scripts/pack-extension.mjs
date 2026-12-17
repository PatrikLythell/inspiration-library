// Builds the browser extension zip for the Chrome Web Store.
//   GOOGLE_EXTENSION_CLIENT_ID=123-abc.apps.googleusercontent.com node scripts/pack-extension.mjs
// Without a client id the silent Chrome-profile sign-in is left out and the sign-in window is used.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const src = path.join(root, 'extension')
const out = path.join(root, 'extension-dist')
const stage = path.join(out, 'stage')
fs.rmSync(out, { recursive: true, force: true })
fs.cpSync(src, stage, { recursive: true, filter: (p) => !p.endsWith('README.md') })

const manifestPath = path.join(stage, 'manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const clientId = process.env.GOOGLE_EXTENSION_CLIENT_ID?.trim()
if (clientId) manifest.oauth2.client_id = clientId
else delete manifest.oauth2
if (process.env.EXTENSION_SERVER_URL) {
  fs.writeFileSync(path.join(stage, 'config.js'), `export const DEFAULT_SERVER = ${JSON.stringify(process.env.EXTENSION_SERVER_URL)}\n`)
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

const zip = path.join(out, `inspiration-bank-${manifest.version}.zip`)
execFileSync('zip', ['-qr', zip, '.'], { cwd: stage })
console.log(`${zip}${clientId ? '' : '  (no GOOGLE_EXTENSION_CLIENT_ID: silent sign-in off)'}`)
