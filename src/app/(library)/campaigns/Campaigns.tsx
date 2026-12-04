'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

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
const FACET_ORDER: FacetKey[] = ['mechanics', 'industries', 'roles', 'channels', 'countries', 'sources']
const SOURCE_LABEL: Record<string, string> = { adsoftheworld: 'Ads of the World', '100wattaren': '100-wattaren', upload: 'Added by team' }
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
  return { q: p.get('q') ?? '', filters, open: p.get('c') ? Number(p.get('c')) : null }
}

function writeUrl(q: string, filters: Filters, open: number | null) {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  for (const k of FACET_ORDER) for (const v of filters[k] ?? []) p.append(k, v)
  if (open) p.set('c', String(open))
  const s = p.toString()
  window.history.replaceState(null, '', s ? `/campaigns?${s}` : '/campaigns')
}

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

function CampaignCard({ c, onOpen }: { c: Campaign; onOpen: (id: number) => void }) {
  return (
    <button className="cmp-card" onClick={() => onOpen(c.id)}>
      <div className="cmp-media">
        <Thumb c={c} />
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
}: {
  id: number
  trail: Crumb[]
  onClose: () => void
  onOpen: (id: number, from: Crumb) => void
  onBack: (index: number) => void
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
                    <CampaignCard key={s.id} c={s} onOpen={(sid) => onOpen(sid, { id: c.id, title: c.title, image: c.image })} />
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
    [q, filters],
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on query/filter change
    load(0)
    api<Partial<Record<FacetKey, Facet[]>>>('/facets', { filters }).then(setFacets).catch(() => undefined)
  }, [load, filters])

  useEffect(() => writeUrl(q, filters, open), [q, filters, open])

  const active = FACET_ORDER.flatMap((k) => (filters[k] ?? []).map((v) => ({ k, v })))
  const closeDetail = useCallback(() => (setOpen(null), setTrail([])), [])
  const openFromGrid = useCallback((id: number) => (setTrail([]), setOpen(id)), [])
  const openSimilar = useCallback((id: number, from: Crumb) => (setTrail((t) => [...t, from]), setOpen(id)), [])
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
        <nav className="sec-switch" aria-label="Section">
          <a href="/library">Design</a>
          <a href="/campaigns" className="on" aria-current="page">
            Campaigns
          </a>
        </nav>
        {FACET_ORDER.map((k) =>
          facets[k]?.length ? (
            <section key={k} className="lib-section">
              <h3>{FACET_LABEL[k]}</h3>
              <ul className="cmp-facet">
                {facets[k]!.slice(0, k === 'mechanics' || k === 'industries' ? 24 : 12).map((f) => (
                  <li key={f.value} className={filters[k]?.includes(f.value) ? 'on' : ''} onClick={() => setFilters(toggle(filters, k, f.value))}>
                    <span>{k === 'sources' ? (SOURCE_LABEL[f.value] ?? f.value) : f.value}</span>
                    <em>{f.count}</em>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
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
          {loading && <span className="lib-spin" />}
          {q ? (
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
        <div className="lib-grid cmp-scroll">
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
            <div className="cmp-grid">
              {results.map((c) => (
                <CampaignCard key={c.id} c={c} onOpen={openFromGrid} />
              ))}
            </div>
          )}
          {more && results.length > 0 && !loading && (
            <div className="cmp-more">
              <button className="lib-chip" onClick={() => load(results.length)}>
                Show more
              </button>
            </div>
          )}
        </div>
      </main>
      {open !== null && <Detail key={open} id={open} trail={trail} onClose={closeDetail} onOpen={openSimilar} onBack={goBack} />}
    </div>
  )
}
