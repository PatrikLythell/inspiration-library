import { adminOnly, signedIn } from '../access'
import type { CollectionConfig } from 'payload'

export const Tags: CollectionConfig = {
  slug: 'tags',
  access: { read: signedIn, create: adminOnly, update: adminOnly, delete: adminOnly },
  versions: false,
  admin: {
    useAsTitle: 'name',
  },
  tags: true,
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
  ],
}
