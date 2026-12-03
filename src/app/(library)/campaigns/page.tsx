import config from '@payload-config'
import { headers as getHeaders } from 'next/headers.js'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { Campaigns } from './Campaigns'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Campaigns',
  description: 'Team library of advertising campaigns, searched by idea',
}

/** Campaign section: a separate view from the design references, searched by idea. */
export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await getHeaders() })
  if (!user) redirect('/admin/login?redirect=%2Fcampaigns')
  const sp = await searchParams
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v ? [v] : []) qs.append(k, x)
  return <Campaigns initial={qs.toString()} />
}
