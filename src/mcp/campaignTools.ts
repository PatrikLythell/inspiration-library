import { defineTool } from '@payloadcms/plugin-mcp'

import { campaignFacets, hydrateCampaigns, searchCampaigns, similarCampaigns } from '../campaigns/service'

/**
 * Campaign capability for any assistant: campaigns_search, campaigns_similar, campaigns_get,
 * campaigns_filters. Separate from references_* (design references are searched by look,
 * campaigns by idea). Descriptions stay vendor-neutral so the backend can be swapped.
 */

const site = () => process.env.NEXT_PUBLIC_SERVER_URL ?? ''

const filtersSchema = {
  type: 'object',
  description:
    'Optional filters. Values must match campaigns_filters exactly. industries, channels, mechanics, roles, sources, countries are string arrays; yearFrom/yearTo numbers.',
  properties: {
    industries: { type: 'array', items: { type: 'string' } },
    channels: { type: 'array', items: { type: 'string' } },
    mechanics: { type: 'array', items: { type: 'string' } },
    roles: { type: 'array', items: { type: 'string' } },
    sources: { type: 'array', items: { type: 'string' } },
    countries: { type: 'array', items: { type: 'string' } },
    yearFrom: { type: 'integer' },
    yearTo: { type: 'integer' },
  },
} as const

const brief = (c: any) => ({
  id: c.id,
  title: c.title,
  brand: c.brand,
  agency: c.agency,
  year: c.year,
  country: c.country,
  idea: c.idea.idea,
  insight: c.idea.insight,
  mechanics: c.idea.mechanics,
  strategic_role: c.idea.strategicRole,
  results: c.idea.results || undefined,
  industries: c.industries,
  channels: c.channels,
  awards: c.awards,
  image: c.image,
  video: c.videos[0] ?? undefined,
  source_url: c.sourceUrl,
  library_url: `${site()}/campaigns?c=${c.id}`,
})

const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 1) }] })

export const campaignTools = {
  campaigns_search: defineTool({
    description:
      'Search the team library of advertising campaigns by IDEA, insight or strategy in words (any language), e.g. "a brand turns its product into a game" or "humour about a taboo topic". Finds the same kind of idea across brands, categories, channels and markets. Returns idea, insight, mechanics, results, credits and links. Not for visual look (use references_search for that).',
    annotations: { readOnlyHint: true, title: 'Search campaigns by idea' },
    input: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        filters: filtersSchema,
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
      },
      required: ['query'],
    },
  }).handler(async ({ input, req }) => {
    const i = input as any
    const { results } = await searchCampaigns(req.payload, { query: i.query, filters: i.filters, limit: i.limit ?? 10 })
    return text(results.map(brief))
  }),

  campaigns_similar: defineTool({
    description: 'Campaigns with a similar idea to a campaign id, from other brands, channels and markets.',
    annotations: { readOnlyHint: true, title: 'Similar campaign ideas' },
    input: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        filters: filtersSchema,
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
      },
      required: ['id'],
    },
  }).handler(async ({ input, req }) => {
    const i = input as any
    const { results } = await similarCampaigns(req.payload, { id: i.id, filters: i.filters, limit: i.limit ?? 10 })
    return text(results.map(brief))
  }),

  campaigns_get: defineTool({
    description: 'Full details of one or more campaigns: source case text (challenge, target group, effect), idea card, credits, images and video links.',
    annotations: { readOnlyHint: true, title: 'Get campaigns' },
    input: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'integer' }, minItems: 1, maxItems: 10 } },
      required: ['ids'],
    },
  }).handler(async ({ input, req }) => {
    const cards = await hydrateCampaigns(req.payload, ((input as any).ids ?? []).map(Number), true)
    return text(cards.map((c: any) => ({ ...brief(c), abstract_idea: c.idea.abstractIdea, tone: c.idea.tone, themes: c.idea.themes, images: c.images, videos: c.videos, description: c.description, credits: c.credits })))
  }),

  campaigns_filters: defineTool({
    description: 'The filter values available in the campaign library (mechanics, industries, channels, roles, sources, countries) with counts.',
    annotations: { readOnlyHint: true, title: 'Campaign filters' },
    input: { type: 'object', properties: {} },
  }).handler(async ({ req }) => text(await campaignFacets(req.payload, {}))),
}
