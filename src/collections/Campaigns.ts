import { adminOnly } from '../access'
import type { CollectionConfig } from 'payload'

import {
  campaignCardEndpoint,
  campaignFacetsEndpoint,
  campaignImportEndpoint,
  campaignKeysEndpoint,
  campaignMergeEndpoint,
  campaignSearchEndpoint,
  campaignSimilarEndpoint,
} from '../campaigns/endpoints'

/**
 * Advertising campaigns: a section of its own, kept apart from the visual references.
 * One row per campaign (many assets). People search by idea, not by look, so the
 * vectors are text vectors of the AI idea card: emb_card (idea, insight, mechanics,
 * role, tone, themes) and emb_abstract (the idea told without brand, category or
 * channel). Search fuses both rankings (B+C, chosen 2026-12-03 after a blind eval).
 * Both columns are added in payload.config.ts (afterSchemaInit). Media are link-only.
 */
export const Campaigns: CollectionConfig = {
  slug: 'campaigns',
  versions: false,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'brand', 'agency', 'year', 'source'],
    description: 'Advertising campaigns, searched by idea. Browse at /campaigns.',
  },
  access: {
    read: ({ req }) => Boolean(req.user),
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  endpoints: [
    campaignKeysEndpoint,
    campaignImportEndpoint,
    campaignMergeEndpoint,
    campaignSearchEndpoint,
    campaignFacetsEndpoint,
    campaignSimilarEndpoint,
    campaignCardEndpoint,
  ],
  fields: [
    { name: 'sourceKey', type: 'text', required: true, unique: true, index: true },
    {
      name: 'source',
      type: 'select',
      required: true,
      index: true,
      options: ['adsoftheworld', '100wattaren', 'guldagget', 'contentawards', 'upload'],
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'active',
      index: true,
      options: ['active', 'hidden', 'duplicate', 'dead-link'],
    },
    { name: 'title', type: 'text', required: true },
    { name: 'brand', type: 'text', index: true },
    { name: 'agency', type: 'text' },
    { name: 'year', type: 'number', index: true },
    { name: 'country', type: 'text' },
    { name: 'region', type: 'text' },
    { name: 'industries', type: 'json', admin: { description: 'string[]' } },
    { name: 'channels', type: 'json', admin: { description: 'string[]: media types from the source (Film, Print, OOH …)' } },
    { name: 'awards', type: 'json', admin: { description: 'string[], e.g. "100-wattaren 2024: 100 W", "Cannes Lions Grand Prix"' } },
    { name: 'category', type: 'text', admin: { description: 'Award or source category' } },
    { name: 'description', type: 'textarea', admin: { description: 'Source text (case summary)' } },
    {
      name: 'idea',
      type: 'group',
      admin: { description: 'AI idea card (English), the basis for idea search' },
      fields: [
        { name: 'idea', type: 'text' },
        { name: 'insight', type: 'textarea' },
        { name: 'abstractIdea', type: 'textarea' },
        { name: 'mechanics', type: 'json' },
        { name: 'strategicRole', type: 'text' },
        { name: 'tone', type: 'text' },
        { name: 'themes', type: 'json' },
        { name: 'results', type: 'textarea' },
      ],
    },
    { name: 'images', type: 'json', admin: { description: 'string[]: image URLs on the source (link-only, never stored)' } },
    { name: 'videos', type: 'json', admin: { description: 'string[]: YouTube / Vimeo URLs, played with the source player' } },
    { name: 'credits', type: 'textarea' },
    { name: 'sourceUrl', type: 'text' },
    {
      name: 'alsoAt',
      type: 'json',
      admin: { description: '{source, sourceKey, url, awards}[]: the same campaign on other sources, merged into this one (status "duplicate" on those rows)' },
    },
  ],
}
