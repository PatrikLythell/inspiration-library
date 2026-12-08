import { ownerOrAdmin } from '../access'
import type { CollectionConfig, Endpoint } from 'payload'

import { hydrateCampaigns } from '../campaigns/service'

/**
 * Boards for advertising campaigns, kept apart from the design boards for now
 * (whether boards should be shared across sections is still open).
 */
const signedIn = ({ req }: { req: { user?: unknown } }) => Boolean(req.user)
const refId = (v: any) => Number(typeof v === 'object' && v ? v.id : v)

/** POST /api/campaign-boards/:id/items {add?: number[], remove?: number[]} — adds to the top, skips ones already there. */
const itemsEndpoint: Endpoint = {
  path: '/:id/items',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Sign in first' }, { status: 401 })
    const id = Number(req.routeParams?.id)
    const body: any = (await req.json?.().catch(() => ({}))) ?? {}
    const board: any = await req.payload.findByID({ collection: 'campaign-boards' as any, id, depth: 0, overrideAccess: true })
    let items: { campaign: number; note?: string | null }[] = (board.items ?? []).map((it: any) => ({ campaign: refId(it.campaign), note: it.note ?? null }))
    const remove = new Set((body.remove ?? []).map(Number))
    items = items.filter((it) => !remove.has(it.campaign))
    const have = new Set(items.map((it) => it.campaign))
    const add = [...new Set<number>((body.add ?? []).map(Number).filter(Boolean))].filter((c) => !have.has(c))
    items = [...add.map((campaign) => ({ campaign, note: null })), ...items]
    await req.payload.update({ collection: 'campaign-boards' as any, id, data: { items } as any, overrideAccess: true })
    return Response.json({ id, count: items.length, added: add.length })
  },
}

/** GET /api/campaign-boards/:id/cards — the board's campaigns in board order, in the campaign card shape. */
const cardsEndpoint: Endpoint = {
  path: '/:id/cards',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Sign in first' }, { status: 401 })
    const board: any = await req.payload.findByID({ collection: 'campaign-boards' as any, id: Number(req.routeParams?.id), depth: 0, overrideAccess: true })
    const ids = (board.items ?? []).map((it: any) => refId(it.campaign))
    const results = await hydrateCampaigns(req.payload, ids)
    return Response.json({ board: { id: board.id, name: board.name }, results, total: results.length })
  },
}

/** GET /api/campaign-boards/overview — every campaign board with its count and up to 4 cover images. */
const overviewEndpoint: Endpoint = {
  path: '/overview',
  method: 'get',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Sign in first' }, { status: 401 })
    const { rows } = await (req.payload.db as any).pool.query(`
      SELECT b.id, b.name,
        (SELECT count(*) FROM campaign_boards_items i WHERE i._parent_id = b.id)::int AS count,
        (SELECT coalesce(json_agg(t.url), '[]') FROM (
           SELECT c.images->>0 AS url FROM campaign_boards_items i JOIN campaigns c ON c.id = i.campaign_id
           WHERE i._parent_id = b.id AND c.images->>0 IS NOT NULL ORDER BY i._order LIMIT 4) t) AS covers
      FROM campaign_boards b ORDER BY lower(b.name)`)
    return Response.json({ boards: rows })
  },
}

export const CampaignBoards: CollectionConfig = {
  slug: 'campaign-boards',
  versions: false,
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'owner', 'updatedAt'] },
  access: { read: signedIn, create: signedIn, update: signedIn, delete: ownerOrAdmin },
  endpoints: [overviewEndpoint, itemsEndpoint, cardsEndpoint],
  hooks: {
    beforeChange: [
      ({ req, data, operation }) => {
        if (operation === 'create' && req.user && !data.owner) data.owner = req.user.id
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'campaign', type: 'relationship', relationTo: 'campaigns' as any, required: true },
        { name: 'note', type: 'text' },
      ],
    },
    { name: 'owner', type: 'relationship', relationTo: 'users' },
  ],
}
