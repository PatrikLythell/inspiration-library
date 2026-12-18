import { DEFAULT_SERVER } from './config.js'
import { boards, ensureSession, serverUrl, session, signOut } from './api.js'

const $ = (id) => document.getElementById(id)
const showError = (e) => {
  $('err').hidden = false
  $('err').textContent = e?.message || String(e)
}

async function render() {
  $('open').href = `${await serverUrl()}/library`
  const managed = await chrome.storage.managed.get('serverUrl').catch(() => ({}))
  if (managed?.serverUrl) $('adv').hidden = true
  else {
    const { serverUrl: own } = await chrome.storage.local.get('serverUrl')
    $('server').value = own || DEFAULT_SERVER
  }
  const cmds = await chrome.commands.getAll()
  const k = cmds.find((c) => c.name === 'save-images')?.shortcut
  $('key').textContent = k || 'not set'

  let s = await session()
  if (!s) s = await ensureSession({ interactive: false }).catch(() => null)
  $('out').hidden = Boolean(s)
  $('in').hidden = !s
  if (!s) return
  $('who').textContent = s.email || 'Signed in'
  const { defaultBoard } = await chrome.storage.local.get('defaultBoard')
  try {
    const sel = $('board')
    sel.length = 1
    for (const b of await boards()) sel.add(new Option(b.name, b.id))
    sel.value = defaultBoard ? String(defaultBoard) : ''
  } catch (e) {
    showError(e)
  }
}

$('signin').onclick = async () => {
  try {
    await ensureSession({ interactive: true })
    await render()
  } catch (e) {
    showError(e)
  }
}
$('signout').onclick = async (e) => {
  e.preventDefault()
  await signOut()
  await render()
}
$('board').onchange = (e) => chrome.storage.local.set({ defaultBoard: Number(e.target.value) || null })
$('server').onchange = async (e) => {
  await chrome.storage.local.set({ serverUrl: e.target.value.trim() })
  await signOut()
  await render()
}
$('pick').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] })
    window.close()
  } catch {
    showError('This page cannot be read by extensions.')
  }
}
render().catch(showError)
