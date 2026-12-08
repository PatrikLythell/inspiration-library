import type { Access, FieldAccess, PayloadRequest } from 'payload'

/**
 * Two roles. Admins (PPP) run the library and the admin panel. Members (invited guests) can search,
 * use boards and add their own images, but cannot change or delete the library or other users.
 * A user without a role (created before roles existed) counts as admin.
 */
type U = { id?: number | string; role?: string | null } | null | undefined
export const isAdminUser = (u: U) => Boolean(u) && u!.role !== 'member'
export const isAdmin = ({ req }: { req: PayloadRequest }) => isAdminUser(req.user as U)
export const signedIn: Access = ({ req }) => Boolean(req.user)
export const adminOnly: Access = ({ req }) => isAdminUser(req.user as U)
export const adminField: FieldAccess = ({ req }) => isAdminUser(req.user as U)
/** Admins see/edit everyone; a member only their own account (e.g. to change password). */
export const selfOrAdmin: Access = ({ req }) => {
  const u = req.user as U
  if (!u) return false
  return isAdminUser(u) ? true : { id: { equals: u.id } }
}
/** Boards are shared: anyone signed in can add to them, but only the creator or an admin can delete one. */
export const ownerOrAdmin: Access = ({ req }) => {
  const u = req.user as U
  if (!u) return false
  return isAdminUser(u) ? true : { owner: { equals: u.id } }
}
