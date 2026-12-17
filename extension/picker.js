// Batch save: an overlay that lists every sizeable image on the page; pick, choose a board, save.
;(() => {
  const old = document.getElementById('ppp-ib-picker')
  if (old) return old.remove()

  const MIN = 150
  const IMG_EXT = /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i

  // ---- collect ----
  const found = new Map()
  const abs = (u) => {
    try {
      return new URL(u, location.href).href
    } catch {
      return null
    }
  }
  const add = (src, w, h, alt) => {
    src = src && abs(src)
    if (!src || src.startsWith('blob:') || !/^(https?|data):/.test(src)) return
    if (src.startsWith('data:') && src.length < 2000) return // icons and spacers
    const prev = found.get(src)
    if (!prev || w * h > prev.w * prev.h) found.set(src, { src, w, h, alt: alt || prev?.alt || '' })
  }
  for (const img of document.images) {
    const w = img.naturalWidth, h = img.naturalHeight
    if (Math.max(w, h) < MIN) continue
    // A thumbnail that links to its full-size file: take the full size (as Eagle does).
    const a = img.closest('a[href]')
    if (a && IMG_EXT.test(a.getAttribute('href') || '')) add(a.href, w * 2, h * 2, img.alt)
    else add(img.currentSrc || img.src, w, h, img.alt)
  }
  for (const v of document.querySelectorAll('video[poster]')) add(v.poster, v.clientWidth, v.clientHeight, '')
  for (const m of document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]')) add(m.content, 1200, 630, document.title)
  // Background images on big elements (capped so huge pages stay fast).
  let checked = 0
  for (const el of document.body.querySelectorAll('*')) {
    if (++checked > 4000) break
    const r = el.getBoundingClientRect()
    if (r.width < MIN || r.height < MIN) continue
    const bg = getComputedStyle(el).backgroundImage
    const m = bg && bg !== 'none' && /url\(["']?([^"')]+)["']?\)/.exec(bg)
    if (m) add(m[1], Math.round(r.width), Math.round(r.height), el.getAttribute('aria-label') || '')
  }
  const items = [...found.values()].map((it, i) => ({ ...it, key: String(i), on: true }))

  // ---- overlay ----
  const host = document.createElement('div')
  host.id = 'ppp-ib-picker'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>
    :host{all:initial}
    .wrap{position:fixed;inset:0;z-index:2147483647;background:rgba(12,12,12,.94);color:#f5f0e6;display:flex;flex-direction:column;font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    header{display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid #2a2a2a;flex-wrap:wrap}
    h1{font-size:15px;font-weight:600;margin:0 8px 0 0}
    .muted{opacity:.6}
    button,select{font:inherit;color:inherit;background:#232323;border:1px solid #3a3a3a;border-radius:7px;padding:6px 11px;cursor:pointer}
    button.primary{background:#f5f0e6;color:#141414;border-color:#f5f0e6;font-weight:600}
    button:disabled{opacity:.4;cursor:default}
    .sp{flex:1}
    .grid{flex:1;overflow:auto;padding:18px 20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;align-content:start}
    .c{position:relative;border-radius:8px;overflow:hidden;background:#1d1d1d;aspect-ratio:1;cursor:pointer;outline:2px solid transparent}
    .c img{width:100%;height:100%;object-fit:contain;display:block}
    .c.on{outline-color:#f5f0e6}
    .c:not(.on) img{opacity:.35}
    .k{position:absolute;top:7px;left:7px;width:18px;height:18px;border-radius:5px;border:2px solid #f5f0e6;background:rgba(0,0,0,.4)}
    .c.on .k{background:#f5f0e6}
    .c.on .k::after{content:"";position:absolute;left:4px;top:0;width:5px;height:10px;border:solid #141414;border-width:0 2px 2px 0;transform:rotate(45deg)}
    .z{position:absolute;bottom:6px;left:7px;font-size:11px;opacity:.75;text-shadow:0 1px 2px #000}
    .s{position:absolute;inset:auto 6px 6px auto;font-size:11px;padding:2px 7px;border-radius:10px;background:#141414}
    .s.ok{background:#2f7a3e}.s.dup{background:#5a5a5a}.s.error{background:#a8382b}
    .empty{padding:60px;text-align:center;opacity:.7;grid-column:1/-1}
  </style>
  <div class="wrap">
    <header>
      <h1>Save to Inspiration Bank</h1>
      <span class="muted count"></span>
      <button class="all">Select all</button>
      <button class="none">Select none</button>
      <span class="sp"></span>
      <span class="muted who"></span>
      <select class="board" title="Also add to a board"><option value="">No board</option></select>
      <button class="primary go" disabled>Signing in…</button>
      <button class="x" title="Close (Esc)">✕</button>
    </header>
    <div class="grid"></div>
  </div>`
  document.documentElement.appendChild(host)
  const $ = (s) => root.querySelector(s)
  const grid = $('.grid')

  if (!items.length) grid.innerHTML = '<div class="empty">No images of at least 150 px on this page.</div>'
  for (const it of items) {
    const c = document.createElement('div')
    c.className = 'c on'
    c.dataset.key = it.key
    c.innerHTML = '<img loading="lazy" referrerpolicy="no-referrer-when-downgrade"><span class="k"></span><span class="z"></span>'
    c.querySelector('img').src = it.src
    c.querySelector('.z').textContent = it.w && it.h ? `${it.w}×${it.h}` : ''
    c.addEventListener('click', () => {
      if (busy) return
      it.on = !it.on
      c.classList.toggle('on', it.on)
      refresh()
    })
    it.el = c
    grid.appendChild(c)
  }

  let ready = false
  let busy = false
  const refresh = () => {
    const n = items.filter((i) => i.on).length
    $('.count').textContent = `${n} of ${items.length} selected`
    const go = $('.go')
    if (ready && !busy) {
      go.disabled = !n
      go.textContent = n ? `Save ${n}` : 'Save'
    }
  }
  refresh()

  const close = () => {
    host.remove()
    document.removeEventListener('keydown', onKey, true)
    try {
      port.disconnect()
    } catch {}
  }
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    }
  }
  document.addEventListener('keydown', onKey, true)
  $('.x').onclick = close
  $('.all').onclick = () => !busy && (items.forEach((i) => (i.on = true, i.el.classList.add('on'))), refresh())
  $('.none').onclick = () => !busy && (items.forEach((i) => (i.on = false, i.el.classList.remove('on'))), refresh())

  // ---- talk to the extension ----
  const port = chrome.runtime.connect({ name: 'picker' })
  let done = 0
  let total = 0
  const tally = { ok: 0, dup: 0, error: 0 }
  port.onMessage.addListener((m) => {
    if (m.type === 'fatal') {
      $('.go').textContent = m.error
      return
    }
    if (m.type === 'ready') {
      ready = true
      $('.who').textContent = m.email || ''
      const sel = $('.board')
      for (const b of m.boards) {
        const o = document.createElement('option')
        o.value = b.id
        o.textContent = b.name
        sel.appendChild(o)
      }
      if (m.defaultBoard) sel.value = String(m.defaultBoard)
      refresh()
    }
    if (m.type === 'item') {
      const it = items.find((i) => i.key === m.key)
      const s = it.el.querySelector('.s') || it.el.appendChild(document.createElement('span'))
      s.className = `s ${m.state}`
      s.textContent = m.state === 'ok' ? 'Saved' : m.state === 'dup' ? 'Already in' : 'Failed'
      if (m.error) s.title = m.error
      tally[m.state]++
      done++
      $('.go').textContent = `Saving ${done}/${total}…`
    }
    if (m.type === 'finished') {
      const go = $('.go')
      go.disabled = false
      go.textContent = 'Open library'
      go.onclick = () => window.open(m.library, '_blank')
      $('.count').textContent = `${tally.ok} saved · ${tally.dup} already there${tally.error ? ` · ${tally.error} failed` : ''}`
    }
  })
  port.postMessage({ type: 'init' })

  $('.go').onclick = () => {
    const pick = items.filter((i) => i.on)
    if (!pick.length || busy) return
    busy = true
    total = pick.length
    $('.go').disabled = true
    $('.go').textContent = `Saving 0/${total}…`
    for (const i of items) if (!i.on) i.el.style.display = 'none'
    port.postMessage({
      type: 'save',
      board: Number($('.board').value) || null,
      items: pick.map(({ key, src, alt }) => ({ key, src, alt })),
    })
  }
})()
