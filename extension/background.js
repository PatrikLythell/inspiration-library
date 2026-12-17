import { api, boards, ensureSession, serverUrl } from './api.js'

const MAX_SIDE = 2400 // keeps an upload well under the server's 4.5 MB request cap
const MIN_SIDE = 64

// ---------- menus ----------

function buildMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'save-image', title: 'Save to Inspiration Bank', contexts: ['image'] })
    chrome.contextMenus.create({ id: 'save-link-image', title: 'Save linked image to Inspiration Bank', contexts: ['link'], targetUrlPatterns: ['*://*/*.jpg', '*://*/*.jpeg', '*://*/*.png', '*://*/*.webp', '*://*/*.gif', '*://*/*.avif', '*://*/*.jpg?*', '*://*/*.png?*', '*://*/*.webp?*'] })
    chrome.contextMenus.create({ id: 'pick-images', title: 'Save images from this page…', contexts: ['page', 'image', 'link', 'selection'] })
  })
}

chrome.runtime.onInstalled.addListener(() => {
  buildMenus()
  // Try the silent sign-in right away so the first save needs no click.
  ensureSession({ interactive: false }).catch(() => {})
})
chrome.runtime.onStartup.addListener(buildMenus)

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return
  if (info.menuItemId === 'pick-images') return openPicker(tab)
  const src = info.menuItemId === 'save-link-image' ? info.linkUrl : info.srcUrl
  if (src) saveOne(tab, src)
})

chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd !== 'save-images') return
  tab = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
  if (tab?.id) openPicker(tab)
})

// ---------- single save ----------

async function saveOne(tab, src) {
  const toastId = `t${Date.now()}`
  await toast(tab.id, toastId, 'busy', 'Saving to Inspiration Bank…')
  try {
    const { defaultBoard } = await chrome.storage.local.get('defaultBoard')
    const out = await upload({ src, pageUrl: tab.url, title: tab.title, board: defaultBoard || null })
    const link = out.reference?.id ? `${await serverUrl()}/library?ref=${out.reference.id}` : null
    await toast(tab.id, toastId, 'done', out.duplicate ? 'Already in the Inspiration Bank' : 'Saved to Inspiration Bank', link)
  } catch (e) {
    await toast(tab.id, toastId, 'error', e?.message || 'Could not save the image')
  }
}

// ---------- upload ----------

function base64(buf) {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

const nameFrom = (src) => {
  try {
    return decodeURIComponent(new URL(src).pathname.split('/').pop() || 'image').slice(0, 80)
  } catch {
    return 'image'
  }
}

/** Reads the image in the extension (works for pages that block hotlinking) and shrinks big ones. */
async function readImage(src) {
  const res = await fetch(src, { credentials: 'include' })
  if (!res.ok) throw new Error(`fetch ${res.status}`)
  const blob = await res.blob()
  if (!blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') throw new Error('not an image')
  if (blob.type === 'image/svg+xml') return { data: `data:image/svg+xml;base64,${base64(await blob.arrayBuffer())}` }
  const bmp = await createImageBitmap(blob)
  if (Math.max(bmp.width, bmp.height) < MIN_SIDE) throw Object.assign(new Error('Image is too small'), { final: true })
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  if (scale === 1 && blob.size < 2_400_000 && /jpe?g|png|webp/.test(blob.type)) {
    return { data: `data:${blob.type};base64,${base64(await blob.arrayBuffer())}` }
  }
  // Step down until the upload fits (Vercel caps a request at 4.5 MB; base64 adds a third).
  for (const [side, quality] of [[MAX_SIDE, 0.9], [2000, 0.82], [1600, 0.75]]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height))
    const canvas = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const jpg = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    if (jpg.size < 2_400_000 || side === 1600) return { data: `data:image/jpeg;base64,${base64(await jpg.arrayBuffer())}` }
  }
}

/** Sends one image to the library. Falls back to letting the server fetch the link. */
async function upload({ src, pageUrl, title, alt, board }) {
  const body = {
    filename: nameFrom(src),
    sourceUrl: pageUrl || src,
    context: [title, alt].filter(Boolean).join(' — ').slice(0, 400) || undefined,
    board: board || undefined,
  }
  try {
    if (src.startsWith('data:')) body.image = src
    else body.image = (await readImage(src)).data
  } catch (e) {
    if (e?.final) throw e
    if (!/^https?:/.test(src)) throw new Error('Could not read the image')
    body.url = src
  }
  return api('/api/references/add', { method: 'POST', body: JSON.stringify(body) })
}

// ---------- page toast ----------

async function toast(tabId, id, state, text, link) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [id, state, text, link || null],
      func: (id, state, text, link) => {
        let host = document.getElementById('ppp-ib-toasts')
        if (!host) {
          host = document.createElement('div')
          host.id = 'ppp-ib-toasts'
          host.attachShadow({ mode: 'open' }).innerHTML = `<style>
            :host{all:initial;position:fixed;z-index:2147483647;right:20px;bottom:20px;display:flex;flex-direction:column;gap:8px;font:13px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
            .t{background:#141414;color:#f5f0e6;padding:11px 14px;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center;max-width:340px}
            .t a{color:#f5f0e6;opacity:.75;margin-left:auto;white-space:nowrap}
            .d{width:8px;height:8px;border-radius:50%;flex:none;background:#999}
            .busy .d{animation:p 1s infinite}.done .d{background:#6fcf7f}.error .d{background:#ef6a5b}
            @keyframes p{50%{opacity:.3}}</style>`
          document.documentElement.appendChild(host)
        }
        const root = host.shadowRoot
        let el = root.getElementById(id)
        if (!el) {
          el = document.createElement('div')
          el.id = id
          root.appendChild(el)
        }
        el.className = `t ${state}`
        el.innerHTML = '<span class="d"></span><span class="m"></span>'
        el.querySelector('.m').textContent = text
        if (link) {
          const a = document.createElement('a')
          a.href = link
          a.target = '_blank'
          a.textContent = 'Open'
          el.appendChild(a)
        }
        if (state !== 'busy') setTimeout(() => el.remove(), state === 'error' ? 7000 : 4000)
      },
    })
  } catch {
    // Pages like the Chrome Web Store cannot be scripted; the save itself still ran.
  }
}

// ---------- batch picker ----------

async function openPicker(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] })
  } catch {
    await toast(tab.id, `t${Date.now()}`, 'error', 'This page cannot be read by extensions')
  }
}

// The picker talks to us over a port: it asks for boards, then streams saves back as they finish.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'picker') return
  const tab = port.sender?.tab
  let open = true
  port.onDisconnect.addListener(() => (open = false))
  const send = (m) => open && port.postMessage(m)
  port.onMessage.addListener(async (msg) => {
    if (msg.type === 'init') {
      try {
        const s = await ensureSession()
        const [list, { defaultBoard }] = await Promise.all([boards().catch(() => []), chrome.storage.local.get('defaultBoard')])
        send({ type: 'ready', email: s?.email, boards: list, defaultBoard: defaultBoard || null })
      } catch (e) {
        send({ type: 'fatal', error: e?.message || 'Could not sign in' })
      }
    }
    if (msg.type === 'createBoard') {
      try {
        const out = await api('/api/boards', { method: 'POST', body: JSON.stringify({ name: String(msg.name).slice(0, 120) }) })
        const b = out.doc ?? out
        send({ type: 'board', board: { id: b.id, name: b.name } })
      } catch (e) {
        send({ type: 'board', error: e?.message || 'Could not create the board' })
      }
    }
    if (msg.type === 'save') {
      const queue = [...msg.items]
      const worker = async () => {
        while (queue.length) {
          const it = queue.shift()
          try {
            const out = await upload({ src: it.src, alt: it.alt, pageUrl: tab?.url, title: tab?.title, board: msg.board })
            send({ type: 'item', key: it.key, state: out.duplicate ? 'dup' : 'ok', ref: out.reference?.id })
          } catch (e) {
            send({ type: 'item', key: it.key, state: 'error', error: e?.message })
          }
        }
      }
      // Three at a time: each save is tagged and embedded on the server (~5–8 s).
      await Promise.all([worker(), worker(), worker()])
      send({ type: 'finished', library: `${await serverUrl()}/library${msg.board ? `?board=${msg.board}` : ''}` })
    }
  })
})
