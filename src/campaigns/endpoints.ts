import { isAdminUser } from '../access'
import { timingSafeEqual } from 'node:crypto'
import type { Endpoint, PayloadRequest } from 'payload'

import { embed } from '../search/lib'
import {
  campaignFacets,
  hydrateCampaigns,
  ideaTexts,
  searchCampaigns,
  setCampaignVectors,
  similarCampaigns,
} from './service'

const body = async (req: PayloadRequest): Promise<any> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}

const guard = (req: PayloadRequest) => (req.user ? null : Response.json({ error: 'Sign in first' }, { status: 401 }))

/** Same rule as the reference importer: a signed-in user, or x-import-token matching IMPORT_TOKEN (32+ chars). */
const importGuard = (req: PayloadRequest) => {
  if (isAdminUser(req.user as any)) return null
  if (req.user) return Response.json({ error: 'Admins only' }, { status: 403 })
  const want = process.env.IMPORT_TOKEN ?? ''
  const got = req.headers.get('x-import-token') ?? ''
  if (want.length >= 32 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))) return null
  return Response.json({ error: 'Sign in first' }, { status: 401 })
}

/** POST /api/campaigns/search {query?, filters?, limit?, offset?} */
export const campaignSearchEndpoint: Endpoint = {
  path: '/search',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    return Response.json(await searchCampaigns(req.payload, await body(req)))
  },
}

/** POST /api/campaigns/facets {filters?} */
export const campaignFacetsEndpoint: Endpoint = {
  path: '/facets',
  method: 'post',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const b = await body(req)
    return Response.json(await campaignFacets(req.payload, { filters: b.filters }))
  },
}

/** GET /api/campaigns/:id/similar?limit=24 — similar ideas */
export const campaignSimilarEndpoint: Endpoint = {
  path: '/:id/similar',
  method: 'get',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const limit = Number(new URL(req.url ?? 'http://x').searchParams.get('limit') ?? 24)
    return Response.json(await similarCampaigns(req.payload, { id: Number(req.routeParams?.id), limit }))
  },
}

/** GET /api/campaigns/:id/card — one campaign with source text and credits */
export const campaignCardEndpoint: Endpoint = {
  path: '/:id/card',
  method: 'get',
  handler: async (req) => {
    const denied = guard(req)
    if (denied) return denied
    const [c] = await hydrateCampaigns(req.payload, [Number(req.routeParams?.id)], true)
    return c ? Response.json(c) : Response.json({ error: 'not found' }, { status: 404 })
  },
}

const FIELDS = [
  'source', 'title', 'brand', 'agency', 'year', 'country', 'region', 'industries', 'channels', 'awards',
  'category', 'description', 'idea', 'images', 'videos', 'credits', 'sourceUrl',
] as const

/**
 * POST /api/campaigns/import {campaign: {sourceKey, source, title, …, idea: {…}}, vectors?: {card, abstract}}
 * Upserts by sourceKey. Without vectors the server embeds the idea card itself.
 */
export const campaignImportEndpoint: Endpoint = {
  path: '/import',
  method: 'post',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const b = await body(req)
    const c = b.campaign ?? {}
    if (!c.sourceKey || !c.source || !c.title) return Response.json({ error: 'campaign.sourceKey, source and title required' }, { status: 400 })
    const data: any = { sourceKey: c.sourceKey }
    for (const k of FIELDS) if (c[k] !== undefined) data[k] = c[k]
    if (typeof data.description === 'string') data.description = data.description.slice(0, 8000)
    if (typeof data.credits === 'string') data.credits = data.credits.slice(0, 3000)
    if (data.idea && Array.isArray(data.idea.tone)) data.idea.tone = data.idea.tone.join(', ')
    const existing = await req.payload.find({
      collection: 'campaigns' as any,
      where: { sourceKey: { equals: c.sourceKey } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const doc: any = existing.docs[0]
      ? await req.payload.update({ collection: 'campaigns' as any, id: existing.docs[0].id, data, overrideAccess: true })
      : await req.payload.create({ collection: 'campaigns' as any, data, overrideAccess: true })
    let card: number[] | undefined = b.vectors?.card
    let abstract: number[] | undefined = b.vectors?.abstract
    if (!((card?.length ?? 0) >= 1536 && (abstract?.length ?? 0) >= 1536) && data.idea) {
      const t = ideaTexts(data.idea)
      ;[card, abstract] = await Promise.all([embed({ text: t.card }), embed({ text: t.abstract })])
    }
    if (card && abstract) await setCampaignVectors(req.payload, Number(doc.id), card, abstract)
    return Response.json({ id: doc.id, sourceKey: doc.sourceKey, vectors: Boolean(card && abstract) })
  },
}

/** GET /api/campaigns/keys?source=x — sourceKeys already imported with vectors (resumable imports). */
export const campaignKeysEndpoint: Endpoint = {
  path: '/keys',
  method: 'get',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const u = new URL(req.url ?? 'http://x')
    const { rows } = await (req.payload.db as any).pool.query(
      `SELECT source_key FROM campaigns WHERE source::text = $1 AND emb_card IS NOT NULL ORDER BY id`,
      [u.searchParams.get('source')],
    )
    return Response.json({ keys: rows.map((r: any) => r.source_key) })
  },
}

/**
 * POST /api/campaigns/merge {primary: sourceKey, duplicates: sourceKey[]}
 * The same campaign listed on several sources (or in several award categories) becomes one:
 * the primary keeps its idea card and vectors, gains every award and a link to each other listing
 * (alsoAt), and borrows images/videos it lacks. The duplicates get status "duplicate", so search,
 * browse, similar and facets skip them. Idempotent.
 */
export const campaignMergeEndpoint: Endpoint = {
  path: '/merge',
  method: 'post',
  handler: async (req) => {
    const denied = importGuard(req)
    if (denied) return denied
    const b = await body(req)
    const keys: string[] = [b.primary, ...(Array.isArray(b.duplicates) ? b.duplicates : [])].filter((k) => typeof k === 'string')
    if (keys.length < 2) return Response.json({ error: 'primary and duplicates required' }, { status: 400 })
    const { docs } = await req.payload.find({
      collection: 'campaigns' as any,
      where: { sourceKey: { in: keys } },
      limit: keys.length,
      depth: 0,
      overrideAccess: true,
    })
    const byKey = new Map<string, any>(docs.map((d: any) => [d.sourceKey, d]))
    const primary: any = byKey.get(b.primary)
    if (!primary) return Response.json({ error: 'primary not found' }, { status: 404 })
    const dups: any[] = keys.slice(1).flatMap((k) => (k !== b.primary && byKey.get(k) ? [byKey.get(k)] : []))
    const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : [])
    const awards = [...new Set([...list(primary.awards), ...dups.flatMap((d) => list(d.awards))])]
    const also = new Map<string, any>((Array.isArray(primary.alsoAt) ? primary.alsoAt : []).map((a: any) => [a.sourceKey, a]))
    for (const d of dups) also.set(d.sourceKey, { source: d.source, sourceKey: d.sourceKey, url: d.sourceUrl ?? null, awards: list(d.awards) })
    const data: any = { awards, alsoAt: [...also.values()] }
    if (!list(primary.videos).length) {
      const v = dups.flatMap((d) => list(d.videos))
      if (v.length) data.videos = [...new Set(v)]
    }
    if (!list(primary.images).length) {
      const i = dups.flatMap((d) => list(d.images))
      if (i.length) data.images = [...new Set(i)].slice(0, 12)
    }
    if (primary.status === 'duplicate') data.status = 'active'
    await req.payload.update({ collection: 'campaigns' as any, id: primary.id, data, overrideAccess: true })
    for (const d of dups) {
      if (d.status !== 'duplicate') {
        await req.payload.update({ collection: 'campaigns' as any, id: d.id, data: { status: 'duplicate' }, overrideAccess: true })
      }
    }
    return Response.json({ primary: primary.sourceKey, merged: dups.map((d) => d.sourceKey), awards: awards.length })
  },
}
