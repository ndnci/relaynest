'use client'
import Link from 'next/link'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Badge, Button, Card, Group, SimpleGrid, Stack, Tabs, Text, Title } from '@mantine/core'
import { IconPlugConnected, IconPlus } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { AddProviderModal } from '@/components/add-provider-modal'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { ProviderConnection, ProviderDefinition } from '@/lib/types'
import { fromNow } from '@/lib/format'

const KINDS: ProviderDefinition['kind'][] = ['email', 'storage', 'dns', 'mailbox']

export default function ProvidersPage() {
  const t = useTranslations('providers')
  const tc = useTranslations('common')
  const { can } = useSession()
  const [kind, setKind] = useState<ProviderDefinition['kind']>('email')
  const [adding, setAdding] = useState(false)
  const query = useApiQuery<ProviderConnection[]>(['providers', 'all'], '/providers')
  const test = useApiMutation((id: string) => api<{ ok: boolean; message?: string }>(`/providers/${id}/test`, { method: 'POST' }), { invalidate: [['providers']] })
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} actions={can('providers:manage') && <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>{t('add', { kind: t(`kinds.${kind}`) })}</Button>} />
      <AddProviderModal kind={kind} opened={adding} onClose={() => setAdding(false)} />
      <Tabs value={kind} onChange={(v) => v && setKind(v as ProviderDefinition['kind'])}>
        <Tabs.List mb="md">{KINDS.map((k) => <Tabs.Tab key={k} value={k}>{t(`kinds.${k}`)}</Tabs.Tab>)}</Tabs.List>
      </Tabs>
      <Text size="sm" c="dimmed" mb="md">{t(`kindHelp.${kind}`)}</Text>
      <QueryState query={query} isEmpty={(d) => d.filter((p) => p.kind === kind).length === 0} empty={<Card><EmptyState icon={<IconPlugConnected size={24} />} title={t('emptyTitle')} description={t('emptyText')} /></Card>}>
        {(rows) => (
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {rows.filter((p) => p.kind === kind).map((p) => (
              <Card key={p.id}>
                <Stack gap="xs">
                  <Group justify="space-between" wrap="nowrap">
                    <Title order={4} className="truncate">{p.name}</Title>
                    <StatusBadge status={p.status} />
                  </Group>
                  <Group gap={6}><Badge variant="outline">{p.providerName}</Badge>{p.maturity === 'beta' && <Badge color="orange">{tc('beta')}</Badge>}{p.isDefault && <Badge color="nest">{t('default')}</Badge>}</Group>
                  {p.healthMessage && <Text size="xs" c={p.status === 'failing' ? 'red' : 'dimmed'} lineClamp={2}>{p.healthMessage}</Text>}
                  <Text size="xs" c="dimmed">{t('checked', { when: fromNow(p.lastCheckedAt) })}</Text>
                  <Group mt="xs">
                    <Button size="xs" variant="light" loading={test.isPending && test.variables === p.id} onClick={() => test.mutate(p.id)}>{t('testConnection')}</Button>
                    <Button size="xs" variant="default" component={Link} href={`/providers/${p.id}`}>{tc('details')}</Button>
                  </Group>
                </Stack>
              </Card>
            ))}
          </SimpleGrid>
        )}
      </QueryState>
    </>
  )
}
