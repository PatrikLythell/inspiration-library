// Batch save: a panel listing every sizeable image on the page, with filters, a board and Save.
;(() => {
  const old = document.getElementById('ppp-ib-picker')
  if (old) return old.remove()

  const MIN = 120
  const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|svg)(\?|#|$)/i

  // ---------- collect ----------
  const found = new Map()
  const abs = (u) => {
    try {
      return new URL(u, location.href).href
    } catch {
      return null
    }
  }
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim()
  const titleFor = (el) =>
    clean(
      el?.getAttribute?.('alt') ||
        el?.getAttribute?.('title') ||
        el?.getAttribute?.('aria-label') ||
        el?.closest?.('figure')?.querySelector('figcaption')?.textContent ||
        el?.closest?.('a[title]')?.getAttribute('title'),
    )
  const add = (src, title, hint) => {
    src = src && abs(src)
    if (!src || src.startsWith('blob:') || !/^(https?|data):/.test(src)) return
    if (src.startsWith('data:') && src.length < 2000) return // icons and spacers
    const prev = found.get(src)
    if (prev) return void (prev.title ||= title)
    found.set(src, { src, title, w: hint?.w || 0, h: hint?.h || 0 })
  }
  for (const img of document.images) {
    if (img.naturalWidth && Math.max(img.naturalWidth, img.naturalHeight) < MIN) continue
    // A thumbnail that links to its full-size file: take the full size (as Eagle does).
    const a = img.closest('a[href]')
    if (a && IMG_EXT.test(a.getAttribute('href') || '')) add(a.href, titleFor(img))
    else add(img.currentSrc || img.src, titleFor(img), { w: img.naturalWidth, h: img.naturalHeight })
  }
  for (const s of document.querySelectorAll('picture source[srcset]')) {
    const best = s.srcset.split(',').map((x) => x.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0))[0]
    if (best?.[0]) add(best[0], titleFor(s.parentElement?.querySelector('img')))
  }
  for (const v of document.querySelectorAll('video[poster]')) add(v.poster, titleFor(v))
  for (const m of document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]')) add(m.content, clean(document.title))
  let checked = 0
  for (const el of document.body.querySelectorAll('*')) {
    if (++checked > 5000) break
    const r = el.getBoundingClientRect()
    if (r.width < MIN || r.height < MIN) continue
    const bg = getComputedStyle(el).backgroundImage
    const m = bg && bg !== 'none' && /url\(["']?([^"')]+)["']?\)/.exec(bg)
    if (m) add(m[1], titleFor(el))
  }

  const fmtOf = (src) => {
    if (src.startsWith('data:')) return (/^data:image\/([a-z+]+)/.exec(src)?.[1] || 'img').replace('svg+xml', 'svg').replace('jpeg', 'jpg')
    const m = /\.([a-z0-9]{3,4})(\?|#|$)/i.exec(new URL(src).pathname)
    const e = (m?.[1] || '').toLowerCase().replace('jpeg', 'jpg')
    if (['jpg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(e)) return e
    const q = /[?&](fm|format|f)=([a-z]+)/i.exec(src)?.[2]?.toLowerCase().replace('jpeg', 'jpg')
    return q && ['jpg', 'png', 'webp', 'gif', 'avif'].includes(q) ? q : 'other'
  }
  const domainOf = (src) => (src.startsWith('data:') ? 'inline' : new URL(src).hostname.replace(/^www\./, ''))
  const fileTitle = (src) => {
    if (src.startsWith('data:')) return ''
    const f = decodeURIComponent(new URL(src).pathname.split('/').pop() || '').replace(/\.[a-z0-9]+$/i, '')
    return /^[\w-]{24,}$/.test(f) ? '' : f.replace(/[-_]+/g, ' ')
  }
  const sizeOf = (it) => {
    const m = Math.max(it.w, it.h)
    return m >= 1200 ? 'Large' : m >= 500 ? 'Medium' : 'Small'
  }

  const items = [...found.values()].map((it, i) => ({
    ...it,
    key: String(i),
    fmt: fmtOf(it.src),
    domain: domainOf(it.src),
    title: it.title || fileTitle(it.src) || clean(document.title) || 'Image',
    on: false,
    ready: false,
  }))

  // ---------- panel ----------
  const host = document.createElement('div')
  host.id = 'ppp-ib-picker'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box}
    .back{position:fixed;inset:0;z-index:2147483647;background:rgba(20,20,20,.45);display:flex;align-items:center;justify-content:center;font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1c1c1c}
    .card{width:calc(100vw - 48px);height:calc(100vh - 48px);background:#fff;border-radius:12px;box-shadow:0 24px 80px rgba(0,0,0,.3);display:flex;overflow:hidden}
    .main{flex:1;display:flex;flex-direction:column;min-width:0}
    header{display:flex;align-items:center;gap:18px;padding:16px 22px;border-bottom:1px solid #eee}
    h1{font-size:16px;font-weight:600;margin:0;white-space:nowrap}
    h1 small{font:13px ui-monospace,Menlo,monospace;color:#888;margin-left:6px}
    .zoom{display:flex;align-items:center;gap:8px;margin:0 auto;color:#999}
    .zoom input{width:160px;accent-color:#1c1c1c}
    .zoom button{border:0;background:none;font-size:18px;color:#999;cursor:pointer;padding:0 4px}
    .hbtn{border:1px solid #e3e3e3;background:#fff;border-radius:7px;padding:6px 11px;font:inherit;cursor:pointer;white-space:nowrap}
    .hbtn:hover{background:#f5f5f5}
    .x{font-size:16px;line-height:1;padding:6px 9px}
    .grid{flex:1;overflow:auto;padding:18px 22px 30px;display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--s,190px),1fr));gap:22px 18px;align-content:start}
    .c{cursor:pointer;min-width:0;user-select:none}
    .c[hidden]{display:none}
    .th{position:relative;aspect-ratio:1/0.82;border-radius:8px;display:flex;align-items:center;justify-content:center;background:#f6f6f6;outline:2px solid transparent;outline-offset:2px;transition:outline-color .1s}
    .th img{max-width:92%;max-height:92%;object-fit:contain;display:block;border-radius:2px}
    .c:hover .th{background:#efefef}
    .c.on .th{outline-color:#2f6bff;background:#eef3ff}
    .k{position:absolute;top:8px;left:8px;width:20px;height:20px;border-radius:50%;border:1.5px solid rgba(0,0,0,.25);background:rgba(255,255,255,.9);opacity:0;transition:opacity .1s}
    .c:hover .k,.c.on .k{opacity:1}
    .c.on .k{background:#2f6bff;border-color:#2f6bff}
    .c.on .k::after{content:"";position:absolute;left:6px;top:2.5px;width:5px;height:10px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
    .t{margin-top:9px;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13.5px}
    .m{text-align:center;color:#888;font-size:12.5px;margin-top:2px;font-variant-numeric:tabular-nums}
    .st{position:absolute;right:8px;bottom:8px;font-size:11px;padding:2px 8px;border-radius:10px;color:#fff;background:#777}
    .st.busy{background:#999}.st.ok{background:#2e8b47}.st.dup{background:#6b6b6b}.st.error{background:#c2412f}
    .empty{grid-column:1/-1;padding:80px 20px;text-align:center;color:#888}
    aside{width:300px;border-left:1px solid #eee;background:#fafafa;display:flex;flex-direction:column}
    .side{flex:1;overflow:auto;padding:16px}
    .search{width:100%;border:1px solid #e3e3e3;border-radius:8px;padding:8px 10px 8px 32px;font:inherit;background:#fff url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" stroke="%23888" stroke-width="2"><circle cx="6" cy="6" r="4.5"/><path d="M9.5 9.5 13 13"/></svg>') 10px 50% no-repeat}
    h2{font-size:12.5px;font-weight:600;color:#666;margin:20px 0 8px}
    .f{display:flex;align-items:center;gap:8px;width:100%;border:0;background:#efefef;border-radius:7px;padding:7px 10px;margin-bottom:5px;font:inherit;cursor:pointer;text-align:left;color:inherit}
    .f .n{margin-left:auto;color:#888;font:12px ui-monospace,Menlo,monospace}
    .f .ck{width:12px;color:#1c1c1c}
    .f.off{background:transparent;color:#aaa}.f.off .ck{visibility:hidden}
    .f:hover{background:#e6e6e6}
    select,.newb{width:100%;border:1px solid #e3e3e3;border-radius:8px;padding:8px 10px;font:inherit;background:#fff;color:inherit}
    .newb{margin-top:6px}
    .who{color:#999;font-size:12px;margin-top:22px;word-break:break-all}
    footer{padding:14px 16px;border-top:1px solid #eee}
    .go{width:100%;border:0;border-radius:8px;padding:11px;font:600 14px/1 inherit;font-family:inherit;color:#fff;background:#2f6bff;cursor:pointer}
    .go:disabled{background:#a9c0ff;cursor:default}
    .note{color:#888;font-size:12px;margin-top:8px;text-align:center;min-height:16px}
  </style>
  <div class="back">
    <div class="card">
      <div class="main">
        <header>
          <h1>Batch Save<small class="count"></small></h1>
          <div class="zoom"><button class="zm" title="Smaller">−</button><input type="range" class="size" min="110" max="360" value="190"><button class="zp" title="Larger">+</button></div>
          <button class="hbtn all">Select all</button>
          <button class="hbtn x" title="Close (Esc)">✕</button>
        </header>
        <div class="grid"></div>
      </div>
      <aside>
        <div class="side">
          <input class="search" placeholder="Search">
          <h2>Resolution</h2><div class="fl" data-k="size"></div>
          <h2>Format</h2><div class="fl" data-k="fmt"></div>
          <h2>Domain</h2><div class="fl" data-k="domain"></div>
          <h2>Board</h2>
          <select class="board"><option value="">No board</option></select>
          <input class="newb" placeholder="+ New board (press Enter)">
          <div class="who"></div>
        </div>
        <footer><button class="go" disabled>Signing in…</button><div class="note"></div></footer>
      </aside>
    </div>
  </div>`
  document.documentElement.appendChild(host)
  const $ = (s) => root.querySelector(s)
  const grid = $('.grid')
  const off = { size: new Set(), fmt: new Set(['other']), domain: new Set() }
  let query = ''
  let ready = false
  let busy = false
  let last = null

  // ---------- tiles ----------
  for (const it of items) {
    const c = document.createElement('div')
    c.className = 'c'
    c.hidden = true
    c.innerHTML = '<div class="th"><img referrerpolicy="no-referrer-when-downgrade" decoding="async"><span class="k"></span></div><div class="t"></div><div class="m"></div>'
    c.querySelector('.t').textContent = it.title
    c.querySelector('.t').title = it.title
    const img = c.querySelector('img')
    const done = () => {
      it.w = it.w || img.naturalWidth
      it.h = it.h || img.naturalHeight
      it.ready = true
      c.querySelector('.m').textContent = it.w ? `${it.w} × ${it.h} / ${it.fmt}` : it.fmt
      render()
    }
    img.onload = done
    img.onerror = () => ((it.broken = true), done())
    img.src = it.src
    c.addEventListener('click', (e) => {
      if (busy) return
      const vis = visible()
      if (e.shiftKey && last) {
        const a = vis.indexOf(last), b = vis.indexOf(it)
        if (a >= 0 && b >= 0) for (const x of vis.slice(Math.min(a, b), Math.max(a, b) + 1)) x.on = true
      } else it.on = !it.on
      last = it
      render()
    })
    it.el = c
    grid.appendChild(c)
  }

  // An image is listed once it has loaded, is big enough and passes the filters.
  const usable = (it) => it.ready && !it.broken && (it.fmt === 'svg' || Math.max(it.w, it.h) >= MIN)
  const passes = (it) =>
    usable(it) &&
    !off.size.has(sizeOf(it)) &&
    !off.fmt.has(it.fmt) &&
    !off.domain.has(it.domain) &&
    (!query || `${it.title} ${it.src}`.toLowerCase().includes(query))
  const visible = () => items.filter((it) => !it.el.hidden)

  const facet = (key, order) => {
    const counts = new Map()
    for (const it of items) if (usable(it)) {
      const v = key === 'size' ? sizeOf(it) : it[key]
      counts.set(v, (counts.get(v) || 0) + 1)
    }
    const box = root.querySelector(`.fl[data-k="${key}"]`)
    const vals = [...counts.keys()].sort((a, b) => (order ? order.indexOf(a) - order.indexOf(b) : counts.get(b) - counts.get(a)))
    box.replaceChildren(
      ...vals.map((v) => {
        const b = document.createElement('button')
        b.className = `f${off[key].has(v) ? ' off' : ''}`
        b.innerHTML = '<span class="ck">✓</span><span class="l"></span><span class="n"></span>'
        b.querySelector('.l').textContent = v
        b.querySelector('.n').textContent = counts.get(v)
        b.onclick = () => {
          off[key].has(v) ? off[key].delete(v) : off[key].add(v)
          render()
        }
        return b
      }),
    )
  }

  let pending = false
  function render() {
    if (pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      for (const it of items) {
        it.el.hidden = !passes(it) && !(busy && it.on)
        if (it.el.hidden && !busy) it.on = false
        it.el.classList.toggle('on', it.on)
      }
      facet('size', ['Large', 'Medium', 'Small'])
      facet('fmt')
      facet('domain')
      const vis = visible()
      const n = items.filter((i) => i.on).length
      $('.count').textContent = `(${n}/${vis.length})`
      $('.all').textContent = vis.length && vis.every((i) => i.on) ? 'Select none' : 'Select all'
      if (!items.some(usable) && items.every((i) => i.ready)) grid.innerHTML = '<div class="empty">No images on this page.</div>'
      if (ready && !busy) {
        $('.go').disabled = !n
        $('.go').textContent = n ? `Save ${n} to Inspiration Bank` : 'Select images to save'
      }
    })
  }
  render()

  // ---------- controls ----------
  const setSize = (v) => {
    $('.size').value = v
    grid.style.setProperty('--s', `${v}px`)
  }
  $('.size').oninput = (e) => setSize(e.target.value)
  $('.zm').onclick = () => setSize(Math.max(110, +$('.size').value - 40))
  $('.zp').onclick = () => setSize(Math.min(360, +$('.size').value + 40))
  $('.search').oninput = (e) => ((query = e.target.value.trim().toLowerCase()), render())
  $('.all').onclick = () => {
    if (busy) return
    const vis = visible()
    const to = !vis.every((i) => i.on)
    vis.forEach((i) => (i.on = to))
    render()
  }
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
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'a' && !e.composedPath().some((n) => n.tagName === 'INPUT')) {
      e.preventDefault()
      $('.all').click()
    }
  }
  document.addEventListener('keydown', onKey, true)
  $('.x').onclick = close
  $('.back').addEventListener('click', (e) => e.target === e.currentTarget && close())

  // ---------- talk to the extension ----------
  const port = chrome.runtime.connect({ name: 'picker' })
  const tally = { ok: 0, dup: 0, error: 0 }
  let total = 0
  const addBoard = (b, select) => {
    const o = new Option(b.name, b.id)
    $('.board').add(o)
    if (select) $('.board').value = String(b.id)
  }
  port.onMessage.addListener((m) => {
    if (m.type === 'fatal') {
      $('.go').textContent = 'Not signed in'
      $('.note').textContent = m.error
    }
    if (m.type === 'ready') {
      ready = true
      $('.who').textContent = m.email ? `Signed in as ${m.email}` : ''
      for (const b of m.boards) addBoard(b)
      if (m.defaultBoard) $('.board').value = String(m.defaultBoard)
      render()
    }
    if (m.type === 'board') {
      if (m.error) $('.note').textContent = m.error
      else addBoard(m.board, true)
      $('.newb').value = ''
      $('.newb').disabled = false
    }
    if (m.type === 'item') {
      const it = items.find((i) => i.key === m.key)
      const s = it.el.querySelector('.st')
      s.className = `st ${m.state}`
      s.textContent = m.state === 'ok' ? 'Saved' : m.state === 'dup' ? 'Already in' : 'Failed'
      if (m.error) s.title = m.error
      tally[m.state]++
      const n = tally.ok + tally.dup + tally.error
      $('.go').textContent = `Saving ${n} of ${total}…`
    }
    if (m.type === 'finished') {
      const go = $('.go')
      go.disabled = false
      go.textContent = 'Open in library'
      go.onclick = () => window.open(m.library, '_blank')
      $('.note').textContent = `${tally.ok} saved · ${tally.dup} already there${tally.error ? ` · ${tally.error} failed` : ''}`
    }
  })
  port.postMessage({ type: 'init' })

  $('.newb').addEventListener('keydown', (e) => {
    const name = e.target.value.trim()
    if (e.key !== 'Enter' || !name || !ready) return
    e.target.disabled = true
    port.postMessage({ type: 'createBoard', name })
  })

  $('.go').onclick = () => {
    const pick = items.filter((i) => i.on)
    if (!pick.length || busy || !ready) return
    busy = true
    total = pick.length
    for (const it of pick) {
      const s = document.createElement('span')
      s.className = 'st busy'
      s.textContent = 'Waiting'
      it.el.querySelector('.th').appendChild(s)
    }
    for (const it of items) if (!it.on) it.el.hidden = true
    $('.go').disabled = true
    $('.go').textContent = `Saving 0 of ${total}…`
    $('.note').textContent = 'You can keep browsing in another tab.'
    port.postMessage({
      type: 'save',
      board: Number($('.board').value) || null,
      items: pick.map(({ key, src, title }) => ({ key, src, alt: title })),
    })
  }
})()
