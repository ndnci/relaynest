'use client'
import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Button, Card, Checkbox, Code, Group, List, MultiSelect, SimpleGrid, Stack, Switch, Table, Tabs, Text, TextInput, Title } from '@mantine/core'
import { LineChart } from '@mantine/charts'
import { IconAlertTriangle, IconCoin, IconPlugConnected, IconTrash } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { CapabilityList } from '@/components/capability-list'
import { CopyValue } from '@/components/copy-value'
import { ProviderLogo } from '@/components/provider-logo'
import { ProviderConfigForm } from '@/components/provider-config-form'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Domain, ProviderConnection, ProviderDefinition, WebhookEndpoint } from '@/lib/types'
import { formatDate, fromNow } from '@/lib/format'

interface PlanItem { action: string; resourceType: string; name: string; description: string; billable: boolean }
interface Plan { items: PlanItem[]; warnings: string[] }
interface Stats { quota: { max24HourSend: number; sentLast24Hours: number; maxSendRate: number }; statistics: { points: Array<{ timestamp: string; deliveryAttempts: number; bounces: number; complaints: number; rejects: number }> } }

export default function ProviderDetailPage() {
  const t = useTranslations('providers')
  const tc = useTranslations('common')
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { can } = useSession()
  const admin = can('providers:manage')
  const query = useApiQuery<ProviderConnection>(['providers', id], `/providers/${id}`)
  const defs = useApiQuery<ProviderDefinition[]>(['provider-definitions'], '/provider-definitions')
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const [config, setConfig] = useState<Record<string, unknown> | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [domainIds, setDomainIds] = useState<string[]>([])
  const [plan, setPlan] = useState<Plan | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [applyLog, setApplyLog] = useState<string[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [revealed, setRevealed] = useState<WebhookEndpoint | null>(null)
  const [providerSecret, setProviderSecret] = useState('')

  const save = useApiMutation(() => api(`/providers/${id}`, { method: 'PATCH', body: { name: name ?? undefined, config: config ?? undefined } }), { invalidate: [['providers']], success: tc('saved'), onSuccess: () => { setConfig(null); setName(null) } })
  const test = useApiMutation(() => api(`/providers/${id}/test`, { method: 'POST' }), { invalidate: [['providers']] })
  const setDefault = useApiMutation((v: boolean) => api(`/providers/${id}`, { method: 'PATCH', body: { isDefault: v } }), { invalidate: [['providers']] })
  const remove = useApiMutation(() => api(`/providers/${id}`, { method: 'DELETE' }), { invalidate: [['providers']], success: tc('deleted'), onSuccess: () => router.push('/providers') })
  const loadPlan = useApiMutation(() => api<Plan>(`/providers/${id}/infrastructure/plan`, { body: { domainIds } }), { onSuccess: (p) => { setPlan(p); setAcknowledged(false) } })
  const apply = useApiMutation(() => api<{ resources: Record<string, string>; log: string[] }>(`/providers/${id}/infrastructure/apply`, { body: { domainIds, confirm: true } }), { invalidate: [['providers']], success: t('infraApplied'), onSuccess: (r) => setApplyLog(r.log) })
  const loadStats = useApiMutation(() => api<Stats>(`/providers/${id}/statistics`), { onSuccess: setStats })
  const createEndpoint = useApiMutation((purpose: 'inbound' | 'events') => api<WebhookEndpoint>(`/providers/${id}/endpoints/${purpose}`, { method: 'POST' }), { invalidate: [['providers', id]], onSuccess: setRevealed })
  const reveal = useApiMutation((endpointId: string) => api<WebhookEndpoint>(`/webhook-endpoints/${endpointId}/secret`), { onSuccess: setRevealed })
  const setSecret = useApiMutation((endpointId: string) => api(`/webhook-endpoints/${endpointId}/secret`, { method: 'PUT', body: { secret: providerSecret } }), { invalidate: [['providers', id]], success: tc('saved'), onSuccess: () => setProviderSecret('') })

  return (
    <QueryState query={query}>
      {(p) => {
        const def = defs.data?.find((d) => d.kind === p.kind && d.key === p.providerKey)
        const values = config ?? p.config
        return (
          <>
            <PageHeader
              title={<Group gap="sm"><ProviderLogo providerKey={p.providerKey} kind={p.kind} size="lg" label={p.providerName} />{p.name}<StatusBadge status={p.status} /></Group>}
              description={`${p.providerName} · ${t(`kinds.${p.kind}`)}`}
              actions={
                <>
                  <Button leftSection={<IconPlugConnected size={16} />} loading={test.isPending} onClick={() => test.mutate(undefined)}>{t('testConnection')}</Button>
                  {admin && <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />} onClick={() => confirmAction({ title: t('deleteTitle'), message: t('deleteText'), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate(undefined) })}>{tc('delete')}</Button>}
                </>
              }
            />
            <Tabs defaultValue="overview" keepMounted={false}>
              <Tabs.List mb="md">
                <Tabs.Tab value="overview">{t('tabOverview')}</Tabs.Tab>
                <Tabs.Tab value="config">{t('tabConfig')}</Tabs.Tab>
                {p.kind === 'email' && <Tabs.Tab value="webhooks">{t('tabWebhooks')}</Tabs.Tab>}
                {p.capabilities.supportsInfrastructureProvisioning && <Tabs.Tab value="infra">{t('tabInfra')}</Tabs.Tab>}
                {p.capabilities.supportsSendingStatistics && <Tabs.Tab value="stats">{t('tabStats')}</Tabs.Tab>}
              </Tabs.List>
              <Tabs.Panel value="overview">
                <SimpleGrid cols={{ base: 1, md: 2 }}>
                  <Card>
                    <Title order={5} mb="sm">{t('health')}</Title>
                    <Stack gap={4}>
                      <Text size="sm">{p.healthMessage ?? t('notChecked')}</Text>
                      <Text size="xs" c="dimmed">{t('checked', { when: fromNow(p.lastCheckedAt) })}{p.healthLatencyMs !== null ? ` · ${p.healthLatencyMs} ms` : ''}</Text>
                      <Switch mt="sm" label={t('defaultFor', { kind: t(`kinds.${p.kind}`) })} checked={p.isDefault} disabled={!admin} onChange={(e) => setDefault.mutate(e.currentTarget.checked)} />
                    </Stack>
                  </Card>
                  <Card>
                    <Title order={5} mb="sm">{t('capabilities')}</Title>
                    <CapabilityList capabilities={p.capabilities} />
                  </Card>
                  <Card>
                    <Title order={5} mb="sm">{t('limitations')}</Title>
                    <List size="sm" spacing={4}>{p.limitations.map((l) => <List.Item key={l}>{l}</List.Item>)}</List>
                  </Card>
                  {Object.keys(p.resources).length > 0 && (
                    <Card>
                      <Title order={5} mb="sm">{t('resources')}</Title>
                      <Table><Table.Tbody>{Object.entries(p.resources).map(([k, v]) => <Table.Tr key={k}><Table.Td><Text size="sm" c="dimmed">{k}</Text></Table.Td><Table.Td><CopyValue value={String(v)} /></Table.Td></Table.Tr>)}</Table.Tbody></Table>
                    </Card>
                  )}
                </SimpleGrid>
              </Tabs.Panel>
              <Tabs.Panel value="config">
                <Card maw={720}>
                  <Stack>
                    <TextInput label={t('connectionName')} value={name ?? p.name} onChange={(e) => setName(e.currentTarget.value)} disabled={!admin} />
                    {def && <ProviderConfigForm providerKey={p.providerKey} fields={def.configFields} values={values} onChange={setConfig} secretsSet={p.secrets} />}
                    <Text size="xs" c="dimmed">{t('secretsNote')}</Text>
                    {admin && <Group justify="flex-end"><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!config && name === null}>{tc('save')}</Button></Group>}
                  </Stack>
                </Card>
              </Tabs.Panel>
              <Tabs.Panel value="webhooks">
                <Stack maw={900}>
                  <Text size="sm" c="dimmed">{t('webhooksHelp')}</Text>
                  {admin && (
                    <Group>
                      {p.capabilities.canReceive && <Button variant="light" onClick={() => createEndpoint.mutate('inbound')}>{t('createInbound')}</Button>}
                      {p.capabilities.supportsDeliveryEvents && p.providerKey !== 'aws-ses' && <Button variant="light" onClick={() => createEndpoint.mutate('events')}>{t('createEvents')}</Button>}
                    </Group>
                  )}
                  {p.providerKey === 'aws-ses' && <Alert color="blue">{t('sesEventsInfo')}</Alert>}
                  {(p.endpoints ?? []).map((e) => (
                    <Card key={e.id}>
                      <Group justify="space-between"><Badge>{t(`purpose.${e.purpose}`)}</Badge><Text size="xs" c="dimmed">{e.lastReceivedAt ? t('lastReceived', { when: fromNow(e.lastReceivedAt) }) : t('neverReceived')}</Text></Group>
                      <CopyValue value={e.url} />
                      <Group mt="xs">
                        <Text size="xs" c="dimmed">{t(`secretSource.${e.secretSource}`)}</Text>
                        {admin && e.secretSource === 'relaynest' && <Button size="xs" variant="subtle" onClick={() => reveal.mutate(e.id)}>{t('revealSecret')}</Button>}
                      </Group>
                      {revealed?.id === e.id && revealed.secret && <Group gap={6}><Text size="xs">{t('secret')}</Text><CopyValue value={revealed.secret} /></Group>}
                      {admin && (
                        <Group mt="xs" align="flex-end">
                          <TextInput size="xs" label={t('providerSecret')} value={providerSecret} onChange={(ev) => setProviderSecret(ev.currentTarget.value)} w={320} />
                          <Button size="xs" variant="light" disabled={providerSecret.length < 8} onClick={() => setSecret.mutate(e.id)}>{t('useProviderSecret')}</Button>
                        </Group>
                      )}
                      {e.failureCount > 0 && <Text size="xs" c="red" mt={4}>{t('failures', { count: e.failureCount })}</Text>}
                    </Card>
                  ))}
                </Stack>
              </Tabs.Panel>
              <Tabs.Panel value="infra">
                <Stack maw={960}>
                  <Alert color="orange" icon={<IconCoin size={18} />} title={t('infraTitle')}>{t('infraHelp')}</Alert>
                  <Group align="flex-end">
                    <MultiSelect label={t('infraDomains')} data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))} value={domainIds} onChange={setDomainIds} w={420} />
                    <Button variant="light" disabled={!admin || domainIds.length === 0} loading={loadPlan.isPending} onClick={() => loadPlan.mutate(undefined)}>{t('dryRun')}</Button>
                  </Group>
                  {plan && (
                    <Card>
                      {plan.warnings.map((w) => <Alert key={w} color="yellow" icon={<IconAlertTriangle size={16} />} mb="xs">{w}</Alert>)}
                      <Table verticalSpacing="xs">
                        <Table.Thead><Table.Tr><Table.Th>{t('action')}</Table.Th><Table.Th>{t('resource')}</Table.Th><Table.Th>{tc('name')}</Table.Th><Table.Th>{t('billable')}</Table.Th></Table.Tr></Table.Thead>
                        <Table.Tbody>{plan.items.map((i) => (
                          <Table.Tr key={i.resourceType + i.name}>
                            <Table.Td><Badge color={i.action === 'create' ? 'nest' : i.action === 'update' ? 'orange' : 'gray'}>{i.action}</Badge></Table.Td>
                            <Table.Td><Text size="sm">{i.resourceType}</Text><Text size="xs" c="dimmed">{i.description}</Text></Table.Td>
                            <Table.Td><Code className="rn-mono">{i.name}</Code></Table.Td>
                            <Table.Td>{i.billable ? <Badge color="orange" leftSection={<IconCoin size={12} />}>{tc('yes')}</Badge> : <Text size="sm" c="dimmed">{tc('no')}</Text>}</Table.Td>
                          </Table.Tr>
                        ))}</Table.Tbody>
                      </Table>
                      <Checkbox mt="md" checked={acknowledged} onChange={(e) => setAcknowledged(e.currentTarget.checked)} label={t('acknowledgeCosts')} />
                      <Group justify="flex-end" mt="md"><Button disabled={!acknowledged} loading={apply.isPending} onClick={() => apply.mutate(undefined)}>{t('applyPlan')}</Button></Group>
                    </Card>
                  )}
                  {applyLog && <Card><Title order={5} mb="xs">{t('applyLog')}</Title><List size="sm">{applyLog.map((l) => <List.Item key={l}>{l}</List.Item>)}</List></Card>}
                </Stack>
              </Tabs.Panel>
              <Tabs.Panel value="stats">
                <Stack>
                  <Group><Button variant="light" loading={loadStats.isPending} onClick={() => loadStats.mutate(undefined)}>{t('loadStats')}</Button></Group>
                  {stats && (
                    <>
                      <SimpleGrid cols={{ base: 1, sm: 3 }}>
                        <Card><Text size="xs" c="dimmed">{t('quota24h')}</Text><Text fw={700} fz="xl">{stats.quota.max24HourSend < 0 ? '∞' : stats.quota.max24HourSend}</Text></Card>
                        <Card><Text size="xs" c="dimmed">{t('sent24h')}</Text><Text fw={700} fz="xl">{stats.quota.sentLast24Hours}</Text></Card>
                        <Card><Text size="xs" c="dimmed">{t('maxRate')}</Text><Text fw={700} fz="xl">{stats.quota.maxSendRate}/s</Text></Card>
                      </SimpleGrid>
                      <Card>
                        {stats.statistics.points.length === 0 ? <Text size="sm" c="dimmed">{t('noStats')}</Text> : (
                          <LineChart h={260} data={stats.statistics.points.map((pt) => ({ ...pt, time: formatDate(pt.timestamp) }))} dataKey="time" series={[{ name: 'deliveryAttempts', label: t('attempts'), color: 'nest.6' }, { name: 'bounces', label: t('bounces'), color: 'orange.6' }, { name: 'complaints', label: t('complaints'), color: 'red.6' }, { name: 'rejects', label: t('rejects'), color: 'gray.6' }]} withLegend />
                        )}
                      </Card>
                    </>
                  )}
                </Stack>
              </Tabs.Panel>
            </Tabs>
          </>
        )
      }}
    </QueryState>
  )
}
