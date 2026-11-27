'use client'
import { Badge } from '@mantine/core'
import { useTranslations } from 'next-intl'

const COLORS: Record<string, string> = {
  healthy: 'teal', verified: 'teal', valid: 'teal', active: 'teal', sent: 'blue', delivered: 'teal', received: 'blue', processed: 'teal',
  pending: 'yellow', verifying: 'yellow', queued: 'yellow', scheduled: 'grape', sending: 'yellow', deferred: 'orange', processing: 'yellow', unknown: 'gray',
  failing: 'red', failed: 'red', invalid: 'red', conflict: 'orange', bounced: 'red', complained: 'red', rejected: 'red', revoked: 'gray', dead: 'red', ignored: 'gray', degraded: 'orange',
}

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations('status')
  return <Badge color={COLORS[status] ?? 'gray'}>{t.has(status) ? t(status) : status}</Badge>
}
