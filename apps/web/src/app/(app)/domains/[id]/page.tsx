'use client'
import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Button, Card, Checkbox, Code, Group, List, Stack, Switch, Table, Tabs, Text, TextInput, Title, Tooltip } from '@mantine/core'
import { IconCheck, IconRefresh, IconTrash, IconWorldCheck } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { CopyValue } from '@/components/copy-value'
import { DiagnosticsReport } from '@/components/diagnostics-report'
import { MailboxSelect } from '@/components/mailbox-select'
import { ProviderSelect } from '@/components/provider-select'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Domain, DnsRecord } from '@/lib/types'
import { formatDate } from '@/lib/format'

interface PlanItem {
  recordId: string
  action: 'create' | 'merge_spf' | 'none' | 'conflict' | 'manual'
  record: { type: string; name: string; value: string; priority?: number | null }
  existing: Array<{ id: string; type: string; value: string }>
  reason?: string
}

function RecordsTable({ records }: { records: DnsRecord[] }) {
  const t = useTranslations('domainDetail')
  return (
    <Table.ScrollContainer minWidth={900}>
      <Table verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('type')}</Table.Th>
            <Table.Th>{t('host')}</Table.Th>
            <Table.Th>{t('value')}</Table.Th>
            <Table.Th>{t('purpose')}</Table.Th>
            <Table.Th>{t('status')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {records.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td><Badge variant="outline">{r.type}</Badge></Table.Td>
              <Table.Td maw={260}><CopyValue value={r.name} /></Table.Td>
              <Table.Td maw={420}>
                <Stack gap={4}>
                  <CopyValue value={r.type === 'MX' && r.priority !== null ? `${r.priority} ${r.value}` : r.value} />
                  {r.suggestedValue && (
                    <Alert color="orange" p="xs">
                      <Text size="xs" fw={600}>{t('mergeSpf')}</Text>
                      <CopyValue value={r.suggestedValue} />
                    </Alert>
                  )}
                  {r.observed.length > 0 && r.status !== 'valid' && <Text size="xs" c="dimmed">{t('observed', { values: r.observed.join(' | ') })}</Text>}
                  {r.note && <Text size="xs" c="dimmed">{r.note}</Text>}
                </Stack>
              </Table.Td>
              <Table.Td>
                <Text size="sm">{t.has(`purposes.${r.purpose}`) ? t(`purposes.${r.purpose}`) : r.purpose}</Text>
                <Text size="xs" c="dimmed">{r.source}{r.required ? '' : ` · ${t('recommended')}`}</Text>
              </Table.Td>
              <Table.Td><StatusBadge status={r.status} /></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

export default function DomainDetailPage() {
  const t = useTranslations('domainDetail')
  const tc = useTranslations('common')
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { can } = useSession()
  const query = useApiQuery<Domain>(['domains', id], `/domains/${id}`)
  const [plan, setPlan] = useState<{ zone: string | null; items: PlanItem[]; readOnly: boolean } | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [inbound, setInbound] = useState<{ mode: string; url?: string; configured?: boolean; notes: string[]; instructions: string[] } | null>(null)
  const [providerSecret, setProviderSecret] = useState('')
  const [catchAllMailbox, setCatchAllMailbox] = useState<string | null>(null)

  const check = useApiMutation(() => api<Domain>(`/domains/${id}/check`, { method: 'POST' }), { invalidate: [['domains']], success: t('checked') })
  const refresh = useApiMutation(() => api<Domain>(`/domains/${id}/refresh`, { method: 'POST' }), { invalidate: [['domains']], success: t('refreshed') })
  const rediagnose = useApiMutation(() => api(`/domains/${id}/diagnose`, { method: 'POST' }), { invalidate: [['domains', id]] })
  const loadPlan = useApiMutation(() => api<{ zone: string | null; items: PlanItem[]; readOnly: boolean }>(`/domains/${id}/dns/plan`), {
    onSuccess: (p) => { setPlan(p); setSelected(p.items.filter((i) => i.action === 'create' || i.action === 'merge_spf').map((i) => i.recordId)) },
  })
  const apply = useApiMutation(() => api<{ applied: string[] }>(`/domains/${id}/dns/apply`, { body: { recordIds: selected, confirm: true } }), { success: t('dnsApplied'), onSuccess: () => loadPlan.mutate(undefined) })
  const configureInbound = useApiMutation(() => api<typeof inbound>(`/domains/${id}/inbound`, { body: providerSecret ? { providerSecret } : {} }), { onSuccess: (r) => setInbound(r), success: t('inboundSaved') })
  const update = useApiMutation((body: Record<string, unknown>) => api(`/domains/${id}`, { method: 'PATCH', body }), { invalidate: [['domains']], success: tc('saved') })
  const remove = useApiMutation(() => api(`/domains/${id}`, { method: 'DELETE' }), { invalidate: [['domains']], success: tc('deleted'), onSuccess: () => router.push('/domains') })

  return (
    <QueryState query={query}>
      {(d) => (
        <>
          <PageHeader
            title={<Group gap="sm"><span className="rn-mono" style={{ fontSize: 'inherit' }}>{d.name}</span><StatusBadge status={d.status} /></Group>}
            description={t('summary', { verified: formatDate(d.verifiedAt), checked: formatDate(d.lastCheckedAt) })}
            actions={
              <>
                <Button leftSection={<IconWorldCheck size={16} />} onClick={() => check.mutate(undefined)} loading={check.isPending}>{t('checkNow')}</Button>
                {can('domains:write') && <Button variant="default" leftSection={<IconRefresh size={16} />} onClick={() => refresh.mutate(undefined)} loading={refresh.isPending}>{t('refreshProviders')}</Button>}
                {can('domains:write') && <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />} onClick={() => confirmAction({ title: t('deleteTitle'), message: t('deleteText'), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate(undefined) })}>{tc('delete')}</Button>}
              </>
            }
          />
          <Tabs defaultValue="records" keepMounted={false}>
            <Tabs.List mb="md">
              <Tabs.Tab value="records">{t('tabRecords')}</Tabs.Tab>
              <Tabs.Tab value="automation">{t('tabAutomation')}</Tabs.Tab>
              <Tabs.Tab value="receiving">{t('tabReceiving')}</Tabs.Tab>
              <Tabs.Tab value="diagnostics">{t('tabDiagnostics')}</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="records">
              <Card p={0}>
                <Text size="sm" c="dimmed" p="md">{t('recordsHelp')}</Text>
                <RecordsTable records={d.records ?? []} />
              </Card>
            </Tabs.Panel>
            <Tabs.Panel value="automation">
              <Stack>
                <Card>
                  <Stack>
                    <Text size="sm">{t('automationHelp')}</Text>
                    <Group align="flex-end">
                      <ProviderSelect kind="dns" label={t('dnsProvider')} value={d.dnsProviderId} onChange={(v) => update.mutate({ dnsProviderId: v })} disabled={!can('domains:write')} w={360} />
                      <Button variant="light" onClick={() => loadPlan.mutate(undefined)} loading={loadPlan.isPending} disabled={!d.dnsProviderId}>{t('reviewChanges')}</Button>
                    </Group>
                  </Stack>
                </Card>
                {plan && (
                  <Card>
                    <Title order={5} mb="xs">{t('planTitle', { zone: plan.zone ?? '—' })}</Title>
                    {plan.readOnly && <Alert color="yellow" mb="sm">{t('readOnly')}</Alert>}
                    <Stack gap="xs">
                      {plan.items.map((item) => (
                        <Group key={item.recordId} wrap="nowrap" align="flex-start">
                          <Checkbox disabled={!(item.action === 'create' || item.action === 'merge_spf')} checked={selected.includes(item.recordId)} onChange={(e) => setSelected((s) => (e.currentTarget.checked ? [...s, item.recordId] : s.filter((x) => x !== item.recordId)))} aria-label={item.record.name} />
                          <Stack gap={2} className="min-w-0">
                            <Group gap={6}><Badge>{t(`actions.${item.action}`)}</Badge><Badge variant="outline">{item.record.type}</Badge><Text size="sm" className="rn-mono">{item.record.name}</Text></Group>
                            <Text size="xs" className="rn-mono">{item.record.value}</Text>
                            {item.existing.length > 0 && <Text size="xs" c="dimmed">{t('existing', { values: item.existing.map((e) => `${e.type} ${e.value}`).join(' | ') })}</Text>}
                            {item.reason && <Text size="xs" c="orange">{t.has(`reasons.${item.reason}`) ? t(`reasons.${item.reason}`) : item.reason}</Text>}
                          </Stack>
                        </Group>
                      ))}
                    </Stack>
                    <Group justify="flex-end" mt="md">
                      <Button
                        leftSection={<IconCheck size={16} />}
                        disabled={selected.length === 0 || plan.readOnly}
                        loading={apply.isPending}
                        onClick={() => confirmAction({ title: t('applyTitle'), message: t('applyText', { count: selected.length }), confirm: t('apply'), cancel: tc('cancel'), onConfirm: () => apply.mutate(undefined) })}
                      >
                        {t('apply')}
                      </Button>
                    </Group>
                  </Card>
                )}
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value="receiving">
              <Stack>
                {!d.receivingEnabled ? (
                  <Alert color="gray">{t('receivingOff')}</Alert>
                ) : (
                  <Card>
                    <Stack>
                      <Text size="sm">{t('inboundHelp')}</Text>
                      <TextInput label={t('providerSecret')} description={t('providerSecretHint')} value={providerSecret} onChange={(e) => setProviderSecret(e.currentTarget.value)} />
                      <Group><Button onClick={() => configureInbound.mutate(undefined)} loading={configureInbound.isPending} disabled={!can('domains:write')}>{t('configureInbound')}</Button></Group>
                      {inbound && (
                        <Alert color={inbound.configured ? 'teal' : 'blue'}>
                          {inbound.url && <Group gap={6} mb={6}><Text size="sm" fw={600}>{t('webhookUrl')}</Text><CopyValue value={inbound.url} /></Group>}
                          <List size="sm">{[...inbound.notes, ...inbound.instructions].map((n) => <List.Item key={n}>{n}</List.Item>)}</List>
                        </Alert>
                      )}
                    </Stack>
                  </Card>
                )}
                <Card>
                  <Stack>
                    <Title order={5}>{t('catchAll')}</Title>
                    <Text size="sm" c="dimmed">{t('catchAllHelp')}</Text>
                    <MailboxSelect label={t('catchAllMailbox')} value={catchAllMailbox ?? d.catchAllMailboxId} onChange={setCatchAllMailbox} w={360} />
                    <Switch label={t('catchAllEnabled')} checked={d.catchAllEnabled} disabled={!can('domains:write')} onChange={(e) => update.mutate({ catchAllEnabled: e.currentTarget.checked, catchAllMailboxId: catchAllMailbox ?? d.catchAllMailboxId })} />
                  </Stack>
                </Card>
                {d.mailFromDomain && <Text size="sm" c="dimmed">{t('mailFromInfo')} <Code>{d.mailFromDomain}</Code></Text>}
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value="diagnostics">
              <Stack>
                <Group><Tooltip label={t('rediagnoseHint')}><Button variant="light" leftSection={<IconRefresh size={16} />} onClick={() => rediagnose.mutate(undefined)} loading={rediagnose.isPending}>{t('rediagnose')}</Button></Tooltip></Group>
                {d.diagnostics && <DiagnosticsReport diagnostics={d.diagnostics} />}
              </Stack>
            </Tabs.Panel>
          </Tabs>
        </>
      )}
    </QueryState>
  )
}
