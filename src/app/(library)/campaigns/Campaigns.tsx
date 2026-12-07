'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import {
  BoardPicker,
  BoardsPanel,
  CardActions,
  FacetSection,
  ItemActions,
  LoadMore,
  restoreScroll,
  sameJSON,
  saveSnapshot,
  historyPush,
  historyReplace,
  SectionSwitch,
  SOURCE_LABEL,
  takeSnapshot,
  useItemKeys,
} from '../shared'

type Idea = {
  idea: string
  insight: string
  abstractIdea: string
  mechanics: string[]
  strategicRole: string
  tone: string
  themes: string[]
  results: string
}
type Campaign = {
  id: number
  sourceKey: string
  source: string
  title: string
  brand: string
  agency: string
  year: number | null
  country: string
  industries: string[]
  channels: string[]
  awards: string[]
  category: string
  image: string | null
  images: string[]
  videos: string[]
  idea: Idea
  sourceUrl: string | null
  description?: string
  credits?: string
}
type Facet = { value: string; count: number }
/** A campaign you came from, shown as a mini thumb + title so you can step back. */
type Crumb = { id: number; title: string; image: string | null }
type CBoard = { id: number; name: string; count: number; covers: string[] }
const crumbOf = (c: Campaign): Crumb => ({ id: c.id, title: c.title, image: c.image })

async function boardsApi<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(`/api/campaign-boards${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}
type Filters = Partial<Record<FacetKey, string[]>>
type FacetKey = 'mechanics' | 'industries' | 'channels' | 'roles' | 'sources' | 'countries'

const PAGE = 48
const FACET_LABEL: Record<FacetKey, string> = {
  mechanics: 'Idea mechanic',
  industries: 'Industry',
  roles: 'Strategic role',
  channels: 'Channel',
  countries: 'Market',
  sources: 'Source',
}
const FACET_ORDER: FacetKey[] = ['sources', 'mechanics', 'industries', 'roles', 'channels', 'countries']
const EXAMPLES = ['a brand turns its product into a game', 'humour about a taboo topic', 'making an invisible problem visible', 'rekrytera unga medarbetare']

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/campaigns${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401) {
    window.location.href = '/admin/login?redirect=%2Fcampaigns'
    throw new Error('signed out')
  }
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

/** YouTube / Vimeo link → privacy-friendly embed URL played by the source's own player. */
export function embedUrl(u: string): string | null {
  const yt = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/)|youtu\.be\/)([\w-]{6,})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`
  const vm = u.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  if (vm) return `https://player.vimeo.com/video/${vm[1]}?dnt=1`
  return null
}

/** A video file on the source's own CDN (e.g. Ads of the World's mp4s), played with a plain <video>. */
export const isVideoFile = (u: string) => /^https:\/\/[^/]+\/[^?#]+\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u)

const toggle = (f: Filters, k: FacetKey, v: string): Filters => {
  const cur = f[k] ?? []
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]
  const out = { ...f, [k]: next }
  if (!next.length) delete out[k]
  return out
}

function readUrl(qs: string) {
  const p = new URLSearchParams(qs)
  const filters: Filters = {}
  for (const k of FACET_ORDER) {
    const v = p.getAll(k)
    if (v.length) filters[k] = v
  }
  const sim = p.get('sim') ? Number(p.get('sim')) : null
  return {
    q: p.get('q') ?? '',
    filters,
    open: p.get('c') ? Number(p.get('c')) : null,
    board: p.get('board') ? Number(p.get('board')) : null,
    sim: sim ? ({ id: sim, title: `#${sim}`, image: null } as Crumb) : null,
  }
}

function urlOf(q: string, filters: Filters, open: number | null, board: number | null, sim: number | null) {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  for (const k of FACET_ORDER) for (const v of filters[k] ?? []) p.append(k, v)
  if (board) p.set('board', String(board))
  if (sim) p.set('sim', String(sim))
  if (open) p.set('c', String(open))
  const s = p.toString()
  return s ? `/campaigns?${s}` : '/campaigns'
}
type NavSt = { q: string; filters: Filters; open: number | null; board: number | null; sim: Crumb | null; trail: Crumb[]; closeBack?: boolean }

function Thumb({ c, big }: { c: Campaign; big?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (!c.image || broken)
    return (
      <div className={`cmp-noimg${big ? ' big' : ''}`}>
        <span>{c.brand || c.title}</span>
      </div>
    )
  return <img src={c.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

function Ref({ c, onClick, title }: { c: Crumb; onClick: () => void; title?: string }) {
  const [broken, setBroken] = useState(false)
  return (
    <button className="cmp-ref" onClick={onClick} title={title ?? `Open ${c.title}`}>
      {c.image && !broken ? <img src={c.image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <span className="cmp-ref-blank" />}
      <span className="cmp-ref-t">{c.title}</span>
    </button>
  )
}

type CardActs = { onBoard?: (c: Campaign) => void; onSimilar?: (c: Campaign) => void; onRemove?: (c: Campaign) => void }

/** The campaign card, unchanged, with small hover actions laid over the image corner. */
function CampaignCell({ c, onOpen, onBoard, onSimilar, onRemove, onHover, stacked }: { c: Campaign; onOpen: (id: number) => void; onHover?: (c: Campaign | null) => void; stacked?: boolean } & CardActs) {
  return (
    <div className="cmp-cell" onMouseOver={() => onHover?.(c)} onMouseLeave={() => onHover?.(null)}>
      <CampaignCard c={c} onOpen={onOpen} stacked={stacked} />
      <CardActions
        onSimilar={onSimilar ? () => onSimilar(c) : undefined}
        onBoard={onBoard ? () => onBoard(c) : undefined}
        onRemove={onRemove ? () => onRemove(c) : undefined}
      />
    </div>
  )
}

/** Stacked look: the campaign's first images as a fanned pile; spreads out on hover. */
function Stack({ c }: { c: Campaign }) {
  const imgs = [...new Set([c.image, ...c.images].filter(Boolean) as string[])].slice(0, 3)
  if (imgs.length < 2) return <Thumb c={c} />
  return (
    <div className={`cmp-stack n${imgs.length}`}>
      {imgs
        .map((u, i) => (
          <img key={u} className={`l${i}`} src={u} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />
        ))
        .reverse()}
      <span className="cmp-count">{c.images.length} images</span>
    </div>
  )
}

function CampaignCard({ c, onOpen, stacked }: { c: Campaign; onOpen: (id: number) => void; stacked?: boolean }) {
  return (
    <button className={`cmp-card${stacked ? ' stacked' : ''}`} onClick={() => onOpen(c.id)}>
      <div className="cmp-media">
        {stacked ? <Stack c={c} /> : <Thumb c={c} />}
        {c.videos.length > 0 && <span className="cmp-play" aria-label="Has case film">▶</span>}
      </div>
      <div className="cmp-body">
        <div className="cmp-title">{c.title}</div>
        <div className="cmp-meta">{[c.brand, c.agency, c.year].filter(Boolean).join(' · ')}</div>
        {c.idea.idea && <div className="cmp-idea">{c.idea.idea}</div>}
        <div className="cmp-tags">
          {c.idea.mechanics.slice(0, 3).map((m) => (
            <span key={m} className="cmp-tag">
              {m}
            </span>
          ))}
        </div>
      </div>
    </button>
  )
}

function Detail({
  id,
  trail,
  onClose,
  onOpen,
  onBack,
  onBoard,
  onSimilar,
  keys = true,
}: {
  keys?: boolean
  id: number
  trail: Crumb[]
  onClose: () => void
  onOpen: (id: number, from: Crumb) => void
  onBack: (index: number) => void
  onBoard: (c: Campaign) => void
  onSimilar: (c: Campaign) => void
}) {
  const [c, setC] = useState<Campaign | null>(null)
  const [similar, setSimilar] = useState<Campaign[] | null>(null)
  const [media, setMedia] = useState(0)
  const box = useRef<HTMLElement>(null)
  // Remounted per campaign (key={id}), so state starts empty for each one.
  useEffect(() => {
    api<Campaign>(`/${id}/card`).then(setC).catch(() => undefined)
    api<{ results: Campaign[] }>(`/${id}/similar?limit=12`).then((r) => setSimilar(r.results)).catch(() => setSimilar([]))
  }, [id])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  useItemKeys(keys && Boolean(c), { onBoard: () => c && onBoard(c), onSimilar: () => c && onSimilar(c) })
  const videos = (c?.videos ?? []).map((u) => (isVideoFile(u) ? { kind: 'file' as const, url: u } : { kind: 'video' as const, url: embedUrl(u) ?? '' })).filter((v) => v.url)
  const slides = [...videos, ...(c?.images ?? []).map((u) => ({ kind: 'image' as const, url: u }))]
  const cur = slides[media]
  return (
    <div className="cmp-overlay" onClick={onClose}>
      <article className="cmp-detail" ref={box} onClick={(e) => e.stopPropagation()}>
        <button className="cmp-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        {!c ? (
          <div className="cmp-loading">
            <span className="lib-spin" />
          </div>
        ) : (
          <>
            {trail.length > 0 && (
              <nav className="cmp-trail" aria-label="Where you came from">
                <button className="cmp-back" onClick={() => onBack(trail.length - 1)}>
                  ‹ Back
                </button>
                {trail.map((t, i) => (
                  <React.Fragment key={`${t.id}-${i}`}>
                    <Ref c={t} onClick={() => onBack(i)} />
                    <span className="cmp-trail-sep">›</span>
                  </React.Fragment>
                ))}
                <span className="cmp-trail-here">{c.title}</span>
              </nav>
            )}
            <div className="cmp-stage">
              {cur?.kind === 'file' ? (
                <video key={cur.url} src={cur.url} controls playsInline preload="metadata" poster={c.images[0] || undefined} />
              ) : cur?.kind === 'video' ? (
                <iframe
                  src={cur.url}
                  title={c.title}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : cur?.kind === 'image' ? (
                <img src={cur.url} alt="" referrerPolicy="no-referrer" />
              ) : (
                <Thumb c={c} big />
              )}
            </div>
            {slides.length > 1 && (
              <div className="cmp-strip">
                {slides.map((s, i) => (
                  <button key={s.url} className={i === media ? 'on' : ''} onClick={() => setMedia(i)}>
                    {s.kind !== 'image' ? <span className="cmp-film">▶ Film</span> : <img src={s.url} alt="" referrerPolicy="no-referrer" />}
                  </button>
                ))}
              </div>
            )}
            <div className="cmp-cols">
              <div className="cmp-main">
                <h2>{c.title}</h2>
                <div className="cmp-meta big">{[c.brand, c.agency, c.country, c.year].filter(Boolean).join(' · ')}</div>
                {c.idea.idea && <p className="cmp-bigidea">{c.idea.idea}</p>}
                <dl className="cmp-ideacard">
                  {c.idea.insight && (
                    <>
                      <dt>Insight</dt>
                      <dd>{c.idea.insight}</dd>
                    </>
                  )}
                  {c.idea.abstractIdea && (
                    <>
                      <dt>The idea, for any brand</dt>
                      <dd>{c.idea.abstractIdea}</dd>
                    </>
                  )}
                  {c.idea.results && (
                    <>
                      <dt>Results</dt>
                      <dd>{c.idea.results}</dd>
                    </>
                  )}
                </dl>
                {c.description && (
                  <details className="cmp-source" open={c.source === '100wattaren'}>
                    <summary>Case text from {SOURCE_LABEL[c.source] ?? c.source}</summary>
                    <p>{c.description}</p>
                  </details>
                )}
                {c.credits && (
                  <details className="cmp-source">
                    <summary>Credits</summary>
                    <p>{c.credits}</p>
                  </details>
                )}
              </div>
              <aside className="cmp-facts">
                <ItemActions onBoard={() => onBoard(c)} onSimilar={() => onSimilar(c)} />
                {c.idea.mechanics.length > 0 && (
                  <div>
                    <h4>Mechanics</h4>
                    {c.idea.mechanics.map((m) => (
                      <span key={m} className="cmp-tag">
                        {m}
                      </span>
                    ))}
                  </div>
                )}
                {c.idea.strategicRole && (
                  <div>
                    <h4>Role</h4>
                    {c.idea.strategicRole}
                  </div>
                )}
                {c.idea.tone && (
                  <div>
                    <h4>Tone</h4>
                    {c.idea.tone}
                  </div>
                )}
                {c.industries.length > 0 && (
                  <div>
                    <h4>Industry</h4>
                    {c.industries.join(', ')}
                  </div>
                )}
                {c.channels.length > 0 && (
                  <div>
                    <h4>Channels</h4>
                    {c.channels.join(', ')}
                  </div>
                )}
                {c.awards.length > 0 && (
                  <div>
                    <h4>Awards</h4>
                    {c.awards.join(', ')}
                  </div>
                )}
                {c.sourceUrl && (
                  <a className="lib-link" href={c.sourceUrl} target="_blank" rel="noreferrer">
                    Open on {SOURCE_LABEL[c.source] ?? 'source'} ↗
                  </a>
                )}
              </aside>
            </div>
            <section className="cmp-similar">
              <h3>
                Similar ideas to{' '}
                <Ref c={{ id: c.id, title: c.title, image: c.image }} onClick={() => box.current?.scrollIntoView({ behavior: 'smooth' })} title="Back to the top of this campaign" />
              </h3>
              {similar === null ? (
                <span className="lib-spin" />
              ) : similar.length ? (
                <div className="cmp-grid small">
                  {similar.map((s) => (
                    <CampaignCell key={s.id} c={s} onOpen={(sid) => onOpen(sid, crumbOf(c))} onBoard={onBoard} />
                  ))}
                </div>
              ) : (
                <p className="cmp-muted">No similar ideas yet.</p>
              )}
            </section>
          </>
        )}
      </article>
    </div>
  )
}


export function Campaigns({ initial }: { initial: string }) {
  const start = readUrl(initial)
  const [input, setInput] = useState(start.q)
  const [q, setQ] = useState(start.q)
  const [filters, setFilters] = useState<Filters>(start.filters)
  const [open, setOpen] = useState<number | null>(start.open)
  const [trail, setTrail] = useState<Crumb[]>([])
  const [boards, setBoards] = useState<CBoard[]>([])
  const [board, setBoard] = useState<number | null>(start.board)
  const [simTo, setSimTo] = useState<Crumb | null>(start.sim)
  const gridEl = useRef<HTMLDivElement>(null)
  // Try-out: stacked cards (Patrik 2026-12-07). Remembered per browser; ?look=stack forces it.
  const [stacked, setStacked] = useState(false)
  useEffect(() => {
    try {
      const forced = new URLSearchParams(window.location.search).get('look')
      setStacked(forced ? forced === 'stack' : localStorage.getItem('cmp-look') === 'stack')
    } catch {}
  }, [])
  const setLook = (v: boolean) => {
    setStacked(v)
    try {
      localStorage.setItem('cmp-look', v ? 'stack' : 'cards')
    } catch {}
  }
  const [closedCats, setClosedCats] = useState<Partial<Record<FacetKey, boolean>>>({})
  const restoring = useRef(false)
  const [picker, setPicker] = useState<Campaign | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [results, setResults] = useState<Campaign[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [facets, setFacets] = useState<Partial<Record<FacetKey, Facet[]>>>({})
  const [loading, setLoading] = useState(false)
  const [more, setMore] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(
    async (offset: number) => {
      const n = ++seq.current
      setLoading(true)
      setError(null)
      try {
        if (board || simTo) {
          const r = board
            ? await boardsApi<{ results: Campaign[] }>(`/${board}/cards`)
            : await api<{ results: Campaign[] }>(`/${simTo!.id}/similar?limit=${PAGE}`)
          if (n !== seq.current) return
          setResults(r.results)
          setTotal(r.results.length)
          setMore(false)
          return
        }
        const r = await api<{ results: Campaign[]; total?: number }>('/search', { query: q || undefined, filters, limit: PAGE, offset })
        if (n !== seq.current) return
        setResults((prev) => (offset ? [...prev, ...r.results] : r.results))
        setTotal(r.total ?? null)
        setMore(r.results.length === PAGE && (q ? offset + PAGE < 200 : true))
      } catch (e: any) {
        if (n === seq.current) setError(e?.message === 'signed out' ? null : 'Search failed, try again.')
      } finally {
        if (n === seq.current) setLoading(false)
      }
    },
    [q, filters, board, simTo],
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on query/filter change
    const snap = restoring.current ? takeSnapshot<Campaign>() : undefined
    restoring.current = false
    if (snap) {
      setResults(snap.items)
      setMore(snap.more)
      setTotal(snap.total)
      restoreScroll(gridEl.current, snap.scroll)
    } else load(0)
    api<Partial<Record<FacetKey, Facet[]>>>('/facets', { filters }).then(setFacets).catch(() => undefined)
  }, [load, filters])

  // History: opening a campaign, similar ideas or a board is a step Back returns from; search and filters are not.
  const cur = useRef({ q, filters, board, simTo, results, more, total })
  cur.current = { q, filters, board, simTo, results, more, total }
  useEffect(() => {
    const url = urlOf(q, filters, open, board, simTo?.id ?? null)
    const st: NavSt = { q, filters, open, board, sim: simTo, trail }
    const prev = (window.history.state ?? {}) as Partial<NavSt>
    if (url === window.location.pathname + window.location.search) {
      historyReplace({ ...prev, ...st }, url)
      return
    }
    const listSame = (prev.board ?? null) === board && (prev.sim?.id ?? null) === (simTo?.id ?? null)
    const dive = (open !== null && open !== (prev.open ?? null)) || !listSame
    if (!dive) {
      historyReplace(st, url)
      return
    }
    const c = cur.current
    saveSnapshot({ items: c.results, more: c.more, total: c.total, scroll: gridEl.current?.scrollTop ?? 0 })
    historyPush({ ...st, closeBack: open !== null && (prev.open ?? null) === null && listSame }, url)
  }, [q, filters, open, board, simTo, trail])
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const s: NavSt = e.state?.filters ? e.state : { ...readUrl(window.location.search), trail: [] }
      const c = cur.current
      const listChanged = !sameJSON([c.q, c.filters, c.board, c.simTo?.id], [s.q, s.filters, s.board, s.sim?.id])
      if (listChanged) restoring.current = true
      setInput(s.q)
      setQ(s.q)
      setFilters((f) => (sameJSON(f, s.filters) ? f : s.filters))
      setBoard(s.board)
      setSimTo((x) => ((x?.id ?? null) === (s.sim?.id ?? null) ? x : s.sim))
      setOpen(s.open)
      setTrail(s.trail ?? [])
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const active = FACET_ORDER.flatMap((k) => (filters[k] ?? []).map((v) => ({ k, v })))
  const closeDetail = useCallback(() => {
    if ((window.history.state as NavSt | null)?.closeBack) window.history.back()
    else (setOpen(null), setTrail([]))
  }, [])
  const openFromGrid = useCallback((id: number) => (setTrail([]), setOpen(id)), [])
  const openSimilar = useCallback((id: number, from: Crumb) => (setTrail((t) => [...t, from]), setOpen(id)), [])
  const loadBoards = useCallback(() => {
    boardsApi<{ boards: CBoard[] }>('/overview')
      .then((r) => setBoards(r.boards))
      .catch(() => undefined)
  }, [])
  useEffect(loadBoards, [loadBoards])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const addTo = async (boardId: number, c: Campaign) => {
    try {
      await boardsApi(`/${boardId}/items`, { add: [c.id] })
      setToast(`Added to ${boards.find((b) => b.id === boardId)?.name ?? 'board'}`)
      loadBoards()
      if (board === boardId) void load(0)
    } catch {
      setToast('Could not add to the board')
    }
  }
  const createAndAdd = async (name: string, c: Campaign) => {
    try {
      const { doc } = await boardsApi<{ doc: { id: number } }>('', { name })
      await boardsApi(`/${doc.id}/items`, { add: [c.id] })
      setToast(`Added to ${name}`)
      loadBoards()
    } catch {
      setToast('Could not create the board')
    }
  }
  const createBoard = async (name: string) => {
    try {
      const { doc } = await boardsApi<{ doc: { id: number } }>('', { name })
      setToast(`Created ${name}`)
      loadBoards()
      return doc.id
    } catch {
      setToast('Could not create the board')
      return null
    }
  }
  const removeFrom = async (c: Campaign) => {
    if (!board) return
    await boardsApi(`/${board}/items`, { remove: [c.id] }).catch(() => undefined)
    setResults((r) => r.filter((x) => x.id !== c.id))
    loadBoards()
  }
  const deleteBoard = async (id: number) => {
    if (!window.confirm(`Delete the board “${boards.find((b) => b.id === id)?.name}”? The campaigns stay in the library.`)) return
    await boardsApi(`/${id}`, undefined, 'DELETE').catch(() => undefined)
    if (board === id) setBoard(null)
    loadBoards()
  }
  const moreLike = useCallback((c: Campaign) => {
    setOpen(null)
    setTrail([])
    setBoard(null)
    setSimTo(crumbOf(c))
  }, [])
  const openBoard = (id: number | null) => {
    setSimTo(null)
    setBoard(id)
  }
  const boardName = boards.find((b) => b.id === board)?.name ?? 'Board'
  // Grid shortcuts act on the card under the pointer (B board, S similar, Delete remove from board).
  const hover = useRef<Campaign | null>(null)
  useItemKeys(open === null && !picker, {
    onBoard: () => hover.current && setPicker(hover.current),
    onSimilar: () => hover.current && moreLike(hover.current),
    onRemove: board ? () => hover.current && void removeFrom(hover.current) : undefined,
  })

  const goBack = useCallback(
    (i: number) => {
      const to = trail[i]
      if (!to) return
      setTrail(trail.slice(0, i))
      setOpen(to.id)
    },
    [trail],
  )

  return (
    <div className="lib">
      <aside className="lib-side">
        <SectionSwitch on="campaigns" />
        <BoardsPanel
          boards={boards}
          active={board}
          allLabel="All campaigns"
          onOpen={openBoard}
          onCreate={createBoard}
          onDelete={(id) => void deleteBoard(id)}
        />
        {FACET_ORDER.map((k) => (
          <FacetSection
            key={k}
            label={FACET_LABEL[k]}
            items={facets[k] ?? []}
            open={!closedCats[k]}
            onToggleOpen={() => setClosedCats((o) => ({ ...o, [k]: !o[k] }))}
            isOn={(v) => Boolean(filters[k]?.includes(v))}
            onPick={(v) => setFilters(toggle(filters, k, v))}
            limit={k === 'mechanics' || k === 'industries' ? 24 : 14}
            display={k === 'sources' ? (v) => SOURCE_LABEL[v] ?? v : undefined}
          />
        ))}
      </aside>
      <main className="lib-main">
        <header className="lib-top">
          <form
            className="lib-search"
            onSubmit={(e) => {
              e.preventDefault()
              setQ(input.trim())
            }}
          >
            <input
              id="campaign-search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search by idea, insight or strategy, e.g. “a brand turns its product into a game”"
              aria-label="Search campaigns by idea"
            />
            {input && (
              <button
                type="button"
                className="cmp-clear"
                onClick={() => {
                  setInput('')
                  setQ('')
                }}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </form>
        </header>
        <div className="lib-status">
          <span className="lib-simswitch cmp-look" title="Card look (try-out)">
            <button className={!stacked ? 'on' : ''} onClick={() => setLook(false)}>
              Cards
            </button>
            <button className={stacked ? 'on' : ''} onClick={() => setLook(true)}>
              Stacked
            </button>
          </span>
          {loading && <span className="lib-spin" />}
          {board ? (
            <span className="cmp-status-ref">
              Board <strong>{boardName}</strong> · {results.length}
              <button className="lib-chip" onClick={() => openBoard(null)} title="Close board">
                ✕
              </button>
              <button className="lib-link" onClick={() => deleteBoard(board)}>
                Delete board
              </button>
            </span>
          ) : simTo ? (
            <span className="cmp-status-ref">
              Similar ideas to <Ref c={simTo} onClick={() => setOpen(simTo.id)} />
              <button className="lib-chip" onClick={() => setSimTo(null)} title="Back to all campaigns">
                ✕
              </button>
            </span>
          ) : q ? (
            <span>
              Ideas closest to <strong>“{q}”</strong>
            </span>
          ) : (
            total !== null && (
              <span>
                <strong>{total.toLocaleString('en')}</strong> campaigns
              </span>
            )
          )}
          {active.map(({ k, v }) => (
            <button key={k + v} className="lib-chip" onClick={() => setFilters(toggle(filters, k, v))} title="Remove filter">
              {k === 'sources' ? (SOURCE_LABEL[v] ?? v) : v} ✕
            </button>
          ))}
          {error && <span className="lib-err">{error}</span>}
        </div>
        <div className="lib-grid cmp-scroll" ref={gridEl}>
          {!loading && !results.length && !error ? (
            <div className="cmp-empty">
              <p>No campaigns match.</p>
              {!q && (
                <p>
                  Try an idea:{' '}
                  {EXAMPLES.map((ex) => (
                    <button key={ex} className="lib-link cmp-ex" onClick={() => (setInput(ex), setQ(ex))}>
                      {ex}
                    </button>
                  ))}
                </p>
              )}
            </div>
          ) : (
            <div className={`cmp-grid${stacked ? ' stacked' : ''}`}>
              {results.map((c) => (
                <CampaignCell key={c.id} c={c} onOpen={openFromGrid} onSimilar={moreLike} onBoard={setPicker} onRemove={board ? removeFrom : undefined} onHover={(x) => (hover.current = x)} stacked={stacked} />
              ))}
            </div>
          )}
          <LoadMore active={more && results.length > 0 && !loading} onMore={() => void load(results.length)} />
        </div>
      </main>
      {open !== null && <Detail key={open} id={open} trail={trail} onClose={closeDetail} onOpen={openSimilar} onBack={goBack} onBoard={setPicker} onSimilar={moreLike} keys={!picker} />}
      {picker && (
        <BoardPicker
          boards={boards}
          label={`Add “${picker.title}” to a board`}
          onPick={(id) => {
            void addTo(id, picker)
            setPicker(null)
          }}
          onCreate={(name) => {
            void createAndAdd(name, picker)
            setPicker(null)
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {toast && <div className="lib-toast">{toast}</div>}
    </div>
  )
}
