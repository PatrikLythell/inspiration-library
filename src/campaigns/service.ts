import type { Payload } from 'payload'

import { embed, toLiteral } from '../search/lib'
import { shuffleOrder } from '../search/service'

/**
 * Campaign capability: idea search, similar ideas, facets. Every surface (the /campaigns
 * view, MCP tools, REST) calls these. Kept apart from the reference (design) search.
 *
 * Ranking = B+C: reciprocal-rank fusion of two text vectors of the AI idea card,
 * emb_card (idea, insight, mechanics, role, tone, themes) and emb_abstract (the idea
 * told without brand, category or channel). Both are English, so Swedish and English
 * cases meet on the idea (pilot 2026-12-03: 32% cross-source neighbours vs 1% for raw text).
 */

export const CAMPAIGN_DIMS = 1536
const COLS = ['emb_card', 'emb_abstract'] as const
const RRF_K = 60

/** Matryoshka truncation to CAMPAIGN_DIMS, re-normalised (independent of the reference EMBED_DIMS setting). */
export const cut = (v: number[]): number[] => {
  const s = v.slice(0, CAMPAIGN_DIMS)
  const n = Math.sqrt(s.reduce((a, x) => a + x * x, 0)) || 1
  return s.map((x) => x / n)
}

export type CampaignFilters = {
  industries?: string[]
  channels?: string[]
  mechanics?: string[]
  roles?: string[]
  sources?: string[]
  countries?: string[]
  yearFrom?: number
  yearTo?: number
}

const ARRAY_COLS: Record<string, string> = {
  industries: 'c.industries',
  channels: 'c.channels',
  mechanics: 'c.idea_mechanics',
}

/**
 * Campaign sources kept in the database but left out of every search, browse, facet and "similar" result
 * (like HIDDEN_SOURCES for references). Comma list, empty by default, e.g. HIDDEN_CAMPAIGN_SOURCES=contentawards.
 */
export const hiddenCampaignSources = (): string[] =>
  (process.env.HIDDEN_CAMPAIGN_SOURCES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export function campaignWhere(f: CampaignFilters, params: unknown[]): string {
  const parts = [`c.status = 'active'`]
  const hidden = hiddenCampaignSources()
  if (hidden.length) {
    params.push(hidden)
    parts.push(`NOT (c.source::text = ANY($${params.length}::text[]))`)
  }
  for (const [key, col] of Object.entries(ARRAY_COLS)) {
    const values = (f as any)[key] as string[] | undefined
    if (!values?.length) continue
    params.push(values)
    parts.push(`coalesce(${col} ?| $${params.length}::text[], false)`)
  }
  if (f.roles?.length) {
    params.push(f.roles)
    parts.push(`c.idea_strategic_role = ANY($${params.length}::text[])`)
  }
  if (f.sources?.length) {
    params.push(f.sources)
    parts.push(
      `(c.source::text = ANY($${params.length}::text[]) OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.also_at, '[]'::jsonb)) a WHERE a->>'source' = ANY($${params.length}::text[])))`,
    )
  }
  if (f.countries?.length) {
    params.push(f.countries)
    parts.push(`c.country = ANY($${params.length}::text[])`)
  }
  if (Number.isFinite(f.yearFrom)) {
    params.push(Number(f.yearFrom))
    parts.push(`c.year >= $${params.length}`)
  }
  if (Number.isFinite(f.yearTo)) {
    params.push(Number(f.yearTo))
    parts.push(`c.year <= $${params.length}`)
  }
  return parts.join(' AND ')
}

const pool = (payload: Payload) => (payload.db as any).pool

/** Ranked ids for one vector column (cosine, HNSW), filtered. */
async function rankBy(payload: Payload, col: (typeof COLS)[number], vector: number[], f: CampaignFilters, limit: number, exclude: number[]) {
  const params: unknown[] = [toLiteral(vector)]
  let where = campaignWhere(f, params)
  if (exclude.length) {
    params.push(exclude)
    where += ` AND NOT (c.id = ANY($${params.length}::int[]))`
  }
  params.push(limit)
  const client = await pool(payload).connect()
  try {
    await client.query('BEGIN')
    await client.query(`SET LOCAL hnsw.ef_search = ${Math.min(1000, Math.max(100, limit))}`)
    await client.query(`SET LOCAL hnsw.iterative_scan = relaxed_order`).catch(() => undefined)
    const { rows } = await client.query(
      `SELECT c.id FROM campaigns c WHERE c.${col} IS NOT NULL AND ${where}
       ORDER BY c.${col} <=> $1::halfvec(${CAMPAIGN_DIMS}) LIMIT $${params.length}`,
      params,
    )
    await client.query('COMMIT')
    return rows.map((r: any) => Number(r.id)) as number[]
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw e
  } finally {
    client.release()
  }
}

/** Reciprocal-rank fusion of several rankings. */
export function fuse(rankings: number[][]): number[] {
  const score = new Map<number, number>()
  for (const ranking of rankings) ranking.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (RRF_K + i)))
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

async function fusedSearch(payload: Payload, vectors: Record<(typeof COLS)[number], number[]>, f: CampaignFilters, limit: number, offset: number, exclude: number[] = []) {
  const depth = Math.min(1000, Math.max(100, (offset + limit) * 3))
  const rankings = await Promise.all(COLS.map((col) => rankBy(payload, col, vectors[col], f, depth, exclude)))
  return fuse(rankings).slice(offset, offset + limit)
}

/** Loads campaigns in the given order, in the shared card shape. */
export async function hydrateCampaigns(payload: Payload, ids: number[], full = false) {
  if (!ids.length) return []
  const { docs } = await payload.find({
    collection: 'campaigns' as any,
    where: { id: { in: ids } },
    limit: ids.length,
    depth: 0,
    overrideAccess: true,
  })
  const byId = new Map(docs.map((d: any) => [Number(d.id), d]))
  return ids.flatMap((id) => {
    const d = byId.get(id)
    return d ? [campaignCard(d, full)] : []
  })
}

/** The compact shape every surface uses for one campaign. `full` adds the source text and credits. */
export function campaignCard(d: any, full = false) {
  const images: string[] = Array.isArray(d.images) ? d.images : []
  return {
    id: Number(d.id),
    sourceKey: d.sourceKey,
    source: d.source,
    title: d.title,
    brand: d.brand ?? '',
    agency: d.agency ?? '',
    year: d.year ?? null,
    country: d.country ?? '',
    industries: d.industries ?? [],
    channels: d.channels ?? [],
    awards: d.awards ?? [],
    category: d.category ?? '',
    image: images[0] ?? null,
    images,
    videos: Array.isArray(d.videos) ? d.videos : [],
    idea: {
      idea: d.idea?.idea ?? '',
      insight: d.idea?.insight ?? '',
      abstractIdea: d.idea?.abstractIdea ?? '',
      mechanics: d.idea?.mechanics ?? [],
      strategicRole: d.idea?.strategicRole ?? '',
      tone: d.idea?.tone ?? '',
      themes: d.idea?.themes ?? [],
      results: d.idea?.results ?? '',
    },
    sourceUrl: d.sourceUrl ?? null,
    alsoAt: Array.isArray(d.alsoAt) ? d.alsoAt : [],
    ...(full ? { description: d.description ?? '', credits: d.credits ?? '' } : {}),
  }
}

/** Idea search in words (any language), or browse newest first with filters when there is no query. */
export async function searchCampaigns(
  payload: Payload,
  args: { query?: string; filters?: CampaignFilters; limit?: number; offset?: number; seed?: number },
) {
  const t0 = performance.now()
  const limit = Math.min(args.limit ?? 48, 200)
  const offset = Math.max(0, Number(args.offset ?? 0))
  const f = args.filters ?? {}
  if (!args.query?.trim()) {
    const params: unknown[] = []
    const where = campaignWhere(f, params)
    const [{ rows }, { rows: count }] = await Promise.all([
      pool(payload).query(
        `SELECT c.id FROM campaigns c WHERE ${where} ORDER BY ${shuffleOrder('c.id', args.seed) ?? 'c.year DESC NULLS LAST, c.id DESC'} LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      pool(payload).query(`SELECT count(*)::int AS n FROM campaigns c WHERE ${where}`, params),
    ])
    const results = await hydrateCampaigns(payload, rows.map((r: any) => Number(r.id)))
    return { results, total: count[0].n, timings: { totalMs: performance.now() - t0 } }
  }
  const v = cut(await embed({ text: args.query }))
  const ids = await fusedSearch(payload, { emb_card: v, emb_abstract: v }, f, limit, offset)
  const results = await hydrateCampaigns(payload, ids)
  return { results, timings: { totalMs: performance.now() - t0 } }
}

async function vectorsOf(payload: Payload, id: number) {
  const { rows } = await pool(payload).query(
    `SELECT emb_card::text AS card, emb_abstract::text AS abstract FROM campaigns WHERE id = $1`,
    [id],
  )
  if (!rows[0]?.card || !rows[0]?.abstract) return null
  return { emb_card: JSON.parse(rows[0].card) as number[], emb_abstract: JSON.parse(rows[0].abstract) as number[] }
}

/** Campaigns with a similar idea, from any brand, channel, market or source. */
export async function similarCampaigns(payload: Payload, args: { id: number; limit?: number; filters?: CampaignFilters }) {
  const t0 = performance.now()
  const vectors = await vectorsOf(payload, args.id)
  if (!vectors) return { results: [], timings: {} }
  const ids = await fusedSearch(payload, vectors, args.filters ?? {}, Math.min(args.limit ?? 24, 100), 0, [args.id])
  return { results: await hydrateCampaigns(payload, ids), timings: { totalMs: performance.now() - t0 } }
}

const FACETS: Record<string, string> = {
  mechanics: 'c.idea_mechanics',
  industries: 'c.industries',
  channels: 'c.channels',
}

/** Counts per filter value over the filtered set. */
export async function campaignFacets(payload: Payload, args: { filters?: CampaignFilters }) {
  const params: unknown[] = []
  const where = campaignWhere(args.filters ?? {}, params)
  const out: Record<string, { value: string; count: number }[]> = {}
  await Promise.all([
    ...Object.entries(FACETS).map(async ([key, col]) => {
      const { rows } = await pool(payload).query(
        `SELECT v AS value, count(*)::int AS n FROM campaigns c, jsonb_array_elements_text(
           CASE WHEN jsonb_typeof(${col}) = 'array' THEN ${col} ELSE '[]'::jsonb END) v
         WHERE ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT 40`,
        params,
      )
      out[key] = rows.map((r: any) => ({ value: r.value, count: r.n }))
    }),
    ...([
      ['roles', 'c.idea_strategic_role'],
      ['sources', 'c.source::text'],
      ['countries', 'c.country'],
    ] as const).map(async ([key, col]) => {
      const { rows } = await pool(payload).query(
        `SELECT ${col} AS value, count(*)::int AS n FROM campaigns c WHERE ${where} AND ${col} IS NOT NULL AND ${col} <> ''
         GROUP BY 1 ORDER BY 2 DESC LIMIT 40`,
        params,
      )
      out[key] = rows.map((r: any) => ({ value: r.value, count: r.n }))
    }),
  ])
  return out
}

/** Stores the two idea vectors (any length ≥ 1536; truncated and re-normalised). */
export async function setCampaignVectors(payload: Payload, id: number, card: number[], abstract: number[]) {
  await pool(payload).query(
    `UPDATE campaigns SET emb_card = $2::halfvec(${CAMPAIGN_DIMS}), emb_abstract = $3::halfvec(${CAMPAIGN_DIMS}) WHERE id = $1`,
    [id, toLiteral(cut(card)), toLiteral(cut(abstract))],
  )
}

/** The text that is embedded for each vector; importers and re-embedding jobs must use these. */
export function ideaTexts(idea: { idea?: string; insight?: string; abstractIdea?: string; mechanics?: string[]; strategicRole?: string; tone?: string; themes?: string[] }) {
  const mech = (idea.mechanics ?? []).join(', ')
  return {
    card: `Idea: ${idea.idea ?? ''}\nInsight: ${idea.insight ?? ''}\nMechanics: ${mech}\nRole: ${idea.strategicRole ?? ''}\nTone: ${idea.tone ?? ''}\nThemes: ${(idea.themes ?? []).join(', ')}`,
    abstract: `${idea.abstractIdea ?? ''}\nInsight: ${idea.insight ?? ''}\nMechanics: ${mech}`,
  }
}
