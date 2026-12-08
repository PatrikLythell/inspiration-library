import type { CollectionConfig } from 'payload'

import { adminField, adminOnly, isAdmin, selfOrAdmin } from '../access'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'role', 'updatedAt'],
  },
  access: {
    admin: isAdmin,
    read: selfOrAdmin,
    create: adminOnly,
    update: selfOrAdmin,
    delete: adminOnly,
  },
  auth: true,
  fields: [
    // Email added by default
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'member',
      options: [
        { label: 'Admin (PPP)', value: 'admin' },
        { label: 'Member (search, boards, add images)', value: 'member' },
      ],
      access: { create: adminField, update: adminField },
      admin: { position: 'sidebar' },
    },
  ],
  versions: false,
}
