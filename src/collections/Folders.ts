import { adminOnly, signedIn } from '../access'
import type { CollectionConfig } from 'payload'

export const Folders: CollectionConfig = {
  slug: 'folders',
  access: { read: signedIn, create: adminOnly, update: adminOnly, delete: adminOnly },
  versions: false,
  admin: {
    useAsTitle: 'name',
  },
  folders: true,
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
  ],
}
