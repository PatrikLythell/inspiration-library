import { isAdminUser } from '../access'
import { timingSafeEqual } from 'node:crypto'
import type { Endpoint, PayloadRequest } from 'payload'

import { addReference, fetchImage } from '../import/add'
import { setVector, syncMediaTags, upsertSidecar } from '../import/sidecar'
import { hydrate, nearest } from './lib'
import { byPalette, facets, searchReferences, similarReferences } from './service'

const body = async (req: PayloadRequest): Promise<any> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}

const guard = (req: PayloadRequest) =>
  req.user ? null : Response.json({ error: 'Sign in first' }, { status: 401 })

/**
 * Bulk import (import + keys only): a signed-in user, or the x-import-token header matching IMPORT_TOKEN.
 * Lets a scrape pipeline import without a user password. Off unless IMPORT_TOKEN (32+ chars) is set.
 */
const importGuard = (req: PayloadRequest) => {
  if (isAdminUser(req.user as any)) return null
  if (req.user) return Response.json({ error: 'Admins only' }, { status: 403 })
  const want = process.env.IMPORT_TOKEN ?? ''
  const got = req.headers.get('x-import-token') ?? ''
  if (want.length >= 32 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))) return null
  return Response.json({ error: 'Sign in first' }, { status: 401 })
}

/** POST /api/references/search {query?, imageUrl?, colors?, filters?, limit?, offset?} */
export const searchEndpoint: Endpoint = {
  path: '/search',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = await body(req)
    if (Array.isArray(b.colors) && b.colors.length && !b.imageUrl) {
      return Response.json(await byPalette(req.payload, b))
    }
    return Response.json(await searchReferences(req.payload, b))
  },
}

/** GET /api/references/:id/similar?limit=24 */
export const similarEndpoint: Endpoint = {
  path: '/:id/similar',
  method: 'get',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const id = Number(req.routeParams?.id)
    const limit = Number(new URL(req.url ?? 'http://x').searchParams.get('limit') ?? 24)
    const mode = new URL(req.url ?? 'http://x').searchParams.get('mode') ?? undefined
    return Response.json(await similarReferences(req.payload, { ids: [id], limit, mode }))
  },
}

/**
 * POST /api/references/import {source, sidecar, image?: base64, filename?, vector?: number[3072]}
 * One reference per request (keeps bodies under the 4.5 MB function limit). Signed-in users only.
 */
export const importEndpoint: Endpoint = {
  path: '/import',
  method: 'post',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const b = await body(req)
    if (!b.source || !b.sidecar?.id) return Response.json({ error: 'source and sidecar.id required' }, { status: 400 })
    const file = b.image
      ? { data: Buffer.from(b.image, 'base64'), name: b.filename ?? `${b.sidecar.id}.jpg`, mimetype: 'image/jpeg' }
      : undefined
    const doc: any = await upsertSidecar(req.payload, { sidecar: b.sidecar, source: b.source, file })
    if (Array.isArray(b.vector) && (b.vector.length === 1536 || b.vector.length === 3072)) await setVector(req.payload, doc.id, b.vector)
    return Response.json({ id: doc.id, sourceKey: doc.sourceKey, hasImage: Boolean(doc.image) })
  },
}

/** POST /api/references/sync-tags {offset?, limit?} backfills image tags from reference tags, one page at a time. */
export const syncTagsEndpoint: Endpoint = {
  path: '/sync-tags',
  method: 'post',
  handler: async (req) => {
    const denied = isAdminUser(req.user as any) ? null : Response.json({ error: 'Admins only' }, { status: 403 })
    if (denied) return denied
    const b = await body(req)
    const limit = Math.min(Number(b.limit ?? 50), 200)
    const page = Math.floor(Number(b.offset ?? 0) / limit) + 1
    const res = await req.payload.find({
      collection: 'references',
      where: { image: { exists: true } },
      sort: 'id',
      limit,
      page,
      depth: 0,
      overrideAccess: true,
    })
    let tagged = 0
    for (const r of res.docs as any[]) {
      await syncMediaTags(req.payload, Number(r.image), r.tags ?? {})
      tagged++
    }
    return Response.json({ tagged, totalDocs: res.totalDocs, hasNextPage: res.hasNextPage })
  },
}

/** POST /api/references/facets {filters?} */
export const facetsEndpoint: Endpoint = {
  path: '/facets',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = await body(req)
    return Response.json(await facets(req.payload, { filters: b.filters }))
  },
}

/** POST /api/references/similar {ids: number[], limit?, filters?} = "more like these" */
export const similarSetEndpoint: Endpoint = {
  path: '/similar',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = await body(req)
    const ids = (b.ids ?? []).map(Number).filter(Boolean).slice(0, 50)
    if (!ids.length) return Response.json({ error: 'ids required' }, { status: 400 })
    return Response.json(await similarReferences(req.payload, { ids, limit: b.limit ?? 48, filters: b.filters, mode: b.mode }))
  },
}

/** GET /api/references/:id/card — one reference in the shared card shape (deep links). */
export const cardEndpoint: Endpoint = {
  path: '/:id/card',
  method: 'get',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const [c] = await hydrate(req.payload, [{ id: Number(req.routeParams?.id), score: 0 }])
    return c ? Response.json(c) : Response.json({ error: 'not found' }, { status: 404 })
  },
}

/**
 * POST /api/references/add {image?: base64 | data URL, url?: image link, filename?, sourceUrl?, credit?, context?, board?, force?}
 * `context` (e.g. the page title and alt text) is a hint for the tagger. Used by the library, MCP and the browser extension.
 * Adds your own reference: auto-tagged and embedded like the scraped ones. Returns {duplicate, reference}.
 */
export const addEndpoint: Endpoint = {
  path: '/add',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = await body(req)
    try {
      let data: Buffer
      if (typeof b.image === 'string' && b.image) data = Buffer.from(b.image.replace(/^data:[^,]+,/, ''), 'base64')
      else if (typeof b.url === 'string' && b.url) data = await fetchImage(b.url)
      else return Response.json({ error: 'image or url required' }, { status: 400 })
      const out = await addReference(req.payload, {
        data,
        filename: b.filename,
        sourceUrl: b.sourceUrl ?? (b.image ? null : b.url),
        credit: b.credit ?? null,
        context: typeof b.context === 'string' ? b.context.slice(0, 500) : null,
        board: b.board ? Number(b.board) : null,
        userId: (req.user as any)?.id,
        force: Boolean(b.force),
      })
      return Response.json(out)
    } catch (e: any) {
      return Response.json({ error: e?.message ?? 'Could not add the image' }, { status: 422 })
    }
  },
}

/** GET /api/references/keys?source=x&after=id — sourceKeys already imported (with a vector), 5,000 per page. */
export const keysEndpoint: Endpoint = {
  path: '/keys',
  method: 'get',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const u = new URL(req.url ?? 'http://x')
    const after = Number(u.searchParams.get('after') ?? 0)
    const { rows } = await (req.payload.db as any).pool.query(
      `SELECT id, source_key FROM "references"
       WHERE source = $1 AND id > $2 AND embedding_1536 IS NOT NULL AND (storage = 'linked' OR image_id IS NOT NULL)
       ORDER BY id LIMIT 5000`,
      [u.searchParams.get('source'), after],
    )
    return Response.json({ keys: rows.map((r: any) => r.source_key), last: rows.at(-1)?.id ?? null })
  },
}

/**
 * POST /api/references/nearest {vectors: number[][], limit?} — the closest library references to each vector
 * (cross-source duplicate check for scrape pipelines). Same guard as import: admin or x-import-token. Max 64 vectors per call.
 */
export const nearestEndpoint: Endpoint = {
  path: '/nearest',
  method: 'post',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const b = await body(req)
    const vectors: number[][] = Array.isArray(b.vectors) ? b.vectors.slice(0, 64) : []
    if (!vectors.length) return Response.json({ error: 'vectors required' }, { status: 400 })
    const limit = Math.min(Math.max(Number(b.limit ?? 1), 1), 10)
    const hits = []
    for (const v of vectors) hits.push(await nearest(req.payload, v, { limit }))
    const ids = [...new Set(hits.flat().map((h) => h.id))]
    const { rows } = ids.length
      ? await (req.payload.db as any).pool.query(`SELECT id, source, source_key FROM "references" WHERE id = ANY($1::int[])`, [ids])
      : { rows: [] }
    const meta = new Map(rows.map((r: any) => [Number(r.id), r]))
    return Response.json({
      results: hits.map((hs) =>
        hs.map((h) => ({ id: h.id, score: h.score, source: (meta.get(h.id) as any)?.source, sourceKey: (meta.get(h.id) as any)?.source_key })),
      ),
    })
  },
}
