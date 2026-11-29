'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Anchor, Badge, Button, Card, Table, Text } from '@mantine/core'
import { IconPlus, IconWorldWww } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import type { Domain, ProviderConnection } from '@/lib/types'
import { fromNow } from '@/lib/format'

export default function DomainsPage() {
  const t = useTranslations('domains')
  const { can } = useSession()
  const query = useApiQuery<Domain[]>(['domains'], '/domains')
  const providers = useApiQuery<ProviderConnection[]>(['providers', 'all'], '/providers')
  const name = (id: string | null) => providers.data?.find((p) => p.id === id)?.name ?? '—'
  const add = can('domains:write') ? <Button component={Link} href="/domains/new" leftSection={<IconPlus size={16} />}>{t('add')}</Button> : null
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/domains" actions={add} />
      <Card p={0}>
        <QueryState query={query} isEmpty={(d) => d.length === 0} empty={<EmptyState icon={<IconWorldWww size={24} />} title={t('emptyTitle')} description={t('emptyText')} action={add} />}>
          {(domains) => (
            <Table.ScrollContainer minWidth={760}>
              <Table highlightOnHover verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('domain')}</Table.Th>
                    <Table.Th>{t('status')}</Table.Th>
                    <Table.Th>{t('sending')}</Table.Th>
                    <Table.Th>{t('receiving')}</Table.Th>
                    <Table.Th>{t('dns')}</Table.Th>
                    <Table.Th>{t('lastCheck')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {domains.map((d) => (
                    <Table.Tr key={d.id}>
                      <Table.Td>
                        <Anchor component={Link} href={`/domains/${d.id}`} fw={600}>{d.name}</Anchor>
                        {d.isSubdomain && <Badge ml={8} size="xs" variant="outline">{t('subdomain')}</Badge>}
                      </Table.Td>
                      <Table.Td><StatusBadge status={d.status} /></Table.Td>
                      <Table.Td><Text size="sm">{name(d.emailProviderId)}</Text></Table.Td>
                      <Table.Td><Text size="sm">{d.receivingEnabled ? name(d.receivingProviderId) : t('off')}</Text></Table.Td>
                      <Table.Td><Text size="sm">{d.dnsProviderId ? name(d.dnsProviderId) : t('manualDns')}</Text></Table.Td>
                      <Table.Td><Text size="sm" c="dimmed">{fromNow(d.lastCheckedAt)}</Text></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
        </QueryState>
      </Card>
    </>
  )
}
