'use client'

/**
 * Pieces shared by the Design library and Campaigns, so both sections look and behave the same:
 * the section switch, the Boards sidebar module, the board picker, the hover actions on a card,
 * the "Add to board / More like this" buttons and their keyboard shortcuts (B and S).
 */
import React, { useEffect, useState } from 'react'

export type BoardRow = { id: number; name: string; count: number; covers?: string[]; depth?: number }

/** Design | Campaigns switch at the top of the sidebar. */
export function SectionSwitch({ on }: { on: 'design' | 'campaigns' }) {
  return (
    <nav className="sec-switch" aria-label="Section">
      <a href="/library" className={on === 'design' ? 'on' : undefined} aria-current={on === 'design' ? 'page' : undefined}>
        Design
      </a>
      <a href="/campaigns" className={on === 'campaigns' ? 'on' : undefined} aria-current={on === 'campaigns' ? 'page' : undefined}>
        Campaigns
      </a>
    </nav>
  )
}

/** The Boards module: "All", each board with cover and count, + New, delete, and optional drop targets. */
export function BoardsPanel({
  boards,
  active,
  allLabel,
  onOpen,
  onCreate,
  onDelete,
  onDropOn,
}: {
  boards: BoardRow[]
  active: number | null
  allLabel: string
  onOpen: (id: number | null) => void
  onCreate: (name: string) => Promise<number | null | undefined>
  onDelete: (id: number) => void
  onDropOn?: (e: React.DragEvent, id: number) => void
}) {
  const [newName, setNewName] = useState<string | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  return (
    <section className="lib-section">
      <h3 className="lib-boardhead">
        Boards
        <button className="lib-link" title="New board" onClick={() => setNewName('')}>
          + New
        </button>
      </h3>
      <ul className="lib-boards">
        <li className={active === null ? 'on' : ''} onClick={() => onOpen(null)}>
          <span className="lib-bcover all">◐</span>
          <span className="lib-bname">{allLabel}</span>
        </li>
        {boards.map((b) => (
          <li
            key={b.id}
            className={`${active === b.id ? 'on' : ''}${drop === b.id ? ' drop' : ''}`}
            style={b.depth ? { paddingLeft: 6 + b.depth * 14 } : undefined}
            onClick={() => onOpen(b.id)}
            {...(onDropOn
              ? {
                  onDragOver: (e: React.DragEvent) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setDrop(b.id)
                  },
                  onDragLeave: () => setDrop((d) => (d === b.id ? null : d)),
                  onDrop: (e: React.DragEvent) => {
                    setDrop(null)
                    onDropOn(e, b.id)
                  },
                  title: 'Drop here to add',
                }
              : {})}
          >
            <span className="lib-bcover">{b.covers?.[0] ? <img referrerPolicy="no-referrer" src={b.covers[0]} alt="" /> : null}</span>
            <span className="lib-bname">{b.name}</span>
            <em>{b.count}</em>
            <button
              className="lib-bdel"
              title="Delete board"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(b.id)
              }}
            >
              ×
            </button>
          </li>
        ))}
        {newName !== null && (
          <li className="lib-bnew">
            <input
              autoFocus
              value={newName}
              placeholder="Board name, Enter to create"
              onChange={(e) => setNewName(e.target.value)}
              onBlur={() => setNewName(null)}
              onKeyDown={async (e) => {
                if (e.key === 'Escape') setNewName(null)
                if (e.key === 'Enter' && newName.trim()) {
                  const id = await onCreate(newName.trim())
                  setNewName(null)
                  if (id) onOpen(id)
                }
              }}
            />
          </li>
        )}
      </ul>
    </section>
  )
}

/** Find-or-create picker for "Add to board" (opened with B or the button). */
export function BoardPicker({
  boards,
  label,
  onPick,
  onCreate,
  onClose,
}: {
  boards: BoardRow[]
  label: string
  onPick: (id: number) => void
  onCreate: (name: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const list = boards.filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()))
  const canCreate = Boolean(q.trim()) && !boards.some((b) => b.name.toLowerCase() === q.trim().toLowerCase())
  return (
    <div className="lib-pick-bg" onClick={onClose}>
      <div className="lib-pick" onClick={(e) => e.stopPropagation()}>
        <p>{label}</p>
        <input
          autoFocus
          value={q}
          placeholder="Find or create a board"
          onChange={(e) => {
            setQ(e.target.value)
            setHi(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setHi((h) => Math.min(h + 1, list.length - (canCreate ? 0 : 1)))
            else if (e.key === 'ArrowUp') setHi((h) => Math.max(h - 1, 0))
            else if (e.key === 'Escape') onClose()
            else if (e.key === 'Enter') {
              if (list[hi]) onPick(list[hi].id)
              else if (canCreate) onCreate(q.trim())
            }
          }}
        />
        <ul>
          {list.map((b, i) => (
            <li key={b.id} className={i === hi ? 'on' : ''} onMouseEnter={() => setHi(i)} onClick={() => onPick(b.id)}>
              <span>{b.name}</span>
              <em>{b.count}</em>
            </li>
          ))}
          {canCreate && (
            <li className={hi === list.length ? 'on' : ''} onMouseEnter={() => setHi(list.length)} onClick={() => onCreate(q.trim())}>
              <span>+ Create “{q.trim()}”</span>
            </li>
          )}
          {!list.length && !canCreate && <li className="lib-pick-empty">Type a name to create your first board</li>}
        </ul>
      </div>
    </div>
  )
}

/** The two main actions on an open item (lightbox / detail panel). */
export function ItemActions({ onBoard, onSimilar }: { onBoard: () => void; onSimilar: () => void }) {
  return (
    <div className="lib-lb-actions">
      <button onClick={onBoard} title="Add to board (B)">
        Add to board <kbd>B</kbd>
      </button>
      <button onClick={onSimilar} title="More like this (S)">
        More like this <kbd>S</kbd>
      </button>
    </div>
  )
}

/** Small round actions shown on a card on hover: more like this, add to board, remove from board. */
export function CardActions({ onSimilar, onBoard, onRemove }: { onSimilar?: () => void; onBoard?: () => void; onRemove?: () => void }) {
  const btn = (title: string, label: string, fn: () => void) => (
    <button
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        fn()
      }}
    >
      {label}
    </button>
  )
  return (
    <div className="lib-acts">
      {onSimilar && btn('More like this (S)', '≈', onSimilar)}
      {onBoard && btn('Add to board (B)', '+', onBoard)}
      {onRemove && btn('Remove from board (Delete)', '−', onRemove)}
    </div>
  )
}

/** B = add to board, S = more like this, Delete = remove from the open board. Ignored while typing. */
export function useItemKeys(
  enabled: boolean,
  handlers: { onBoard?: () => void; onSimilar?: () => void; onRemove?: () => void },
) {
  useEffect(() => {
    if (!enabled) return
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || t?.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.key === 'b' || e.key === 'B') && handlers.onBoard) {
        e.preventDefault()
        handlers.onBoard()
      } else if ((e.key === 's' || e.key === 'S') && handlers.onSimilar) {
        e.preventDefault()
        handlers.onSimilar()
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && handlers.onRemove) {
        e.preventDefault()
        handlers.onRemove()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
}

/** Infinite scroll: loads the next page when this marker scrolls into view (both sections). */
export function LoadMore({ active, onMore }: { active: boolean; onMore: () => void }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const cb = React.useRef(onMore)
  cb.current = onMore
  useEffect(() => {
    const el = ref.current
    if (!el || !active) return
    const io = new IntersectionObserver((e) => e[0].isIntersecting && cb.current(), { root: el.closest('.lib-grid'), rootMargin: '800px' })
    io.observe(el)
    return () => io.disconnect()
  }, [active])
  return <div ref={ref} style={{ height: 1 }} />
}

// ---- Back/close keep your place: a snapshot of each grid (items + scroll) taken before diving deeper. ----
export type Snapshot<T> = { items: T[]; more: boolean; total: number | null; scroll: number }
const snapshots = new Map<string, Snapshot<unknown>>()
const here = () => window.location.pathname + window.location.search
/** Remember the grid of the current URL (call right before pushing a new history entry). */
export function saveSnapshot<T>(s: Snapshot<T>) {
  snapshots.set(here(), s as Snapshot<unknown>)
  if (snapshots.size > 30) snapshots.delete(snapshots.keys().next().value as string)
}
/** The remembered grid for the current URL, if any (after back/forward). */
export function takeSnapshot<T>(): Snapshot<T> | undefined {
  return snapshots.get(here()) as Snapshot<T> | undefined
}
/** Scroll a grid back once the restored items have rendered. */
export function restoreScroll(el: HTMLElement | null, top: number) {
  requestAnimationFrame(() => requestAnimationFrame(() => el && (el.scrollTop = top)))
}
export const sameJSON = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Display names for every source, design and campaigns alike. */
export const SOURCE_LABEL: Record<string, string> = {
  brandarchive: 'Brand Archive',
  visualjournal: 'Visual Journal',
  creativeboom: 'Creative Boom',
  bpando: 'BP&O',
  museumdepartment: 'Museum Department',
  upload: 'Added by team',
  generated: 'Generated',
  adsoftheworld: 'Ads of the World',
  '100wattaren': '100-wattaren',
  guldagget: 'Guldägget',
  contentawards: 'Swedish Content Awards',
}

/** One collapsible filter list in the sidebar (Source, Mood, Mechanics …), the same in both sections. */
export function FacetSection({
  label,
  items,
  open,
  onToggleOpen,
  isOn,
  isOff,
  onPick,
  limit = 14,
  display,
}: {
  label: string
  items: { value: string; count: number }[]
  open: boolean
  onToggleOpen: () => void
  isOn: (v: string) => boolean
  isOff?: (v: string) => boolean
  onPick: (v: string, exclude: boolean) => void
  limit?: number
  display?: (v: string) => string
}) {
  if (!items.length) return null
  return (
    <section className="lib-section">
      <h3 className="lib-toggle" onClick={onToggleOpen}>
        <span>{open ? '▾' : '▸'}</span> {label}
      </h3>
      {open && (
        <ul className="lib-facets">
          {items.slice(0, limit).map((f) => (
            <li
              key={f.value}
              className={isOn(f.value) ? 'on' : isOff?.(f.value) ? 'off' : ''}
              title={isOff ? 'Click to include, Alt-click to exclude' : undefined}
              onClick={(e) => onPick(f.value, Boolean(isOff) && e.altKey)}
            >
              <span>{display ? display(f.value) : f.value}</span>
              <em>{f.count}</em>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// History writes keep Next.js's own keys (__NA, tree) on the entry: without them Next reloads the page on Back,
// which threw away the grid and scroll. (Our first write can run before Next patches history.pushState.)
const nextKeys = () => {
  const s = (window.history.state ?? {}) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of ['__NA', '__PRIVATE_NEXTJS_INTERNALS_TREE']) if (k in s) out[k] = s[k]
  return out
}
export const historyPush = (state: object, url: string) => window.history.pushState({ ...nextKeys(), ...state }, '', url)
export const historyReplace = (state: object, url: string) => window.history.replaceState({ ...nextKeys(), ...state }, '', url)

/** Seed for the default random order: one per browser tab, so paging, Back and reload keep the same shuffle. */
export function browseSeed(): number {
  try {
    const k = 'lib-seed'
    const v = Number(sessionStorage.getItem(k))
    if (v > 0) return v
    const s = 1 + Math.floor(Math.random() * 1e9)
    sessionStorage.setItem(k, String(s))
    return s
  } catch {
    return 1 + Math.floor(Math.random() * 1e9)
  }
}

/** Placeholder grid shown while a new result set loads (old results are cleared first). */
export function GridSkeleton({ kind }: { kind: 'design' | 'campaign' }) {
  if (kind === 'campaign')
    return (
      <div className="cmp-grid stacked" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="skel-cmp">
            <div className="skel skel-media" />
            <div className="skel skel-line" style={{ width: '70%' }} />
            <div className="skel skel-line short" style={{ width: '45%' }} />
          </div>
        ))}
      </div>
    )
  const rows = [
    [1.5, 0.8, 1.3, 1, 1.2],
    [1, 1.4, 0.75, 1.6],
    [1.2, 1, 1.5, 0.8, 1.1],
    [0.9, 1.6, 1, 1.3],
  ]
  return (
    <div aria-busy="true" aria-label="Loading">
      {rows.map((r, i) => (
        <div key={i} className="lib-row" style={{ height: 220 }}>
          {r.map((f, j) => (
            <div key={j} className="skel" style={{ flex: f, height: '100%' }} />
          ))}
        </div>
      ))}
    </div>
  )
}
