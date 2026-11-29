'use client'
import Link from 'next/link'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Badge, Button, Card, Group, SimpleGrid, Stack, Tabs, Text, Title } from '@mantine/core'
import { IconChevronRight, IconDatabase, IconInbox, IconMail, IconPlugConnected, IconPlus, IconWorldWww } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { AddProviderModal } from '@/components/add-provider-modal'
import { ProviderLogo } from '@/components/provider-logo'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { ProviderConnection, ProviderDefinition } from '@/lib/types'
import { fromNow } from '@/lib/format'

const KINDS: ProviderDefinition['kind'][] = ['email', 'storage', 'dns', 'mailbox']
const KIND_ICONS = { email: IconMail, storage: IconDatabase, dns: IconWorldWww, mailbox: IconInbox }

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
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/providers" actions={can('providers:manage') && <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>{t('add', { kind: t(`kinds.${kind}`) })}</Button>} />
      <AddProviderModal kind={kind} opened={adding} onClose={() => setAdding(false)} />
      <Tabs value={kind} onChange={(v) => v && setKind(v as ProviderDefinition['kind'])}>
        <Tabs.List mb="md">{KINDS.map((k) => { const KindIcon = KIND_ICONS[k]; return <Tabs.Tab key={k} value={k} leftSection={<KindIcon size={16} />}>{t(`kinds.${k}`)}</Tabs.Tab> })}</Tabs.List>
      </Tabs>
      <Text size="sm" c="dimmed" mb="md">{t(`kindHelp.${kind}`)}</Text>
      <QueryState query={query} isEmpty={(d) => d.filter((p) => p.kind === kind).length === 0} empty={<Card><EmptyState icon={<IconPlugConnected size={24} />} title={t('emptyTitle')} description={t('emptyText')} /></Card>}>
        {(rows) => (
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {rows.filter((p) => p.kind === kind).map((p) => (
              <Card key={p.id} component={Link} href={`/providers/${p.id}`} className="rn-card-interactive">
                <Stack gap="xs">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap" className="min-w-0">
                      <ProviderLogo providerKey={p.providerKey} kind={p.kind} label={p.providerName} />
                      <Title order={4} className="truncate">{p.name}</Title>
                    </Group>
                    <StatusBadge status={p.status} />
                  </Group>
                  <Group gap={6}><Badge variant="outline">{p.providerName}</Badge>{p.maturity === 'beta' && <Badge color="orange">{tc('beta')}</Badge>}{p.isDefault && <Badge color="nest">{t('default')}</Badge>}</Group>
                  {p.healthMessage && <Text size="xs" c={p.status === 'failing' ? 'red' : 'dimmed'} lineClamp={2}>{p.healthMessage}</Text>}
                  <Text size="xs" c="dimmed">{t('checked', { when: fromNow(p.lastCheckedAt) })}</Text>
                  <Group mt="xs" justify="space-between">
                    <Button size="xs" variant="light" leftSection={<IconPlugConnected size={14} />} loading={test.isPending && test.variables === p.id} onClick={(e) => { e.preventDefault(); e.stopPropagation(); test.mutate(p.id) }}>{t('testConnection')}</Button>
                    <Group gap={4} c="dimmed"><Text size="xs">{tc('details')}</Text><IconChevronRight size={14} /></Group>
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
