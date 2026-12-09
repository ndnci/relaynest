'use client'
import { Suspense, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { ActionIcon, Alert, Badge, Button, Card, Code, Group, Pagination, PasswordInput, Select, SimpleGrid, Stack, Switch, Table, Tabs, Text, TextInput, Title } from '@mantine/core'
import { IconRefresh, IconTrash } from '@tabler/icons-react'
import { WORKSPACE_ROLES } from '@relaynest/shared'
import { PageHeader } from '@/components/page-header'
import { AssistantSettings } from '@/components/ai/assistant-settings'
import { EmptyState, QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { confirmAction } from '@/components/confirm'
import { showSecretOnce } from '@/components/secret-once'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import { LOCALES, locales } from '@/i18n/config'
import { setLocale } from '@/app/actions/locale'
import type { AuditEntry, Paginated } from '@/lib/types'
import { formatDate, fromNow } from '@/lib/format'

interface Workspace { id: string; name: string; slug: string; settings: { allowRemoteImagesByDefault?: boolean; smtpGatewayHost?: string | null } }
interface Member { id: string; role: string; userId: string; email: string; fullName: string | null; isActive: boolean; lastLoginAt: string | null }
interface System { version: string; redis: { ok: boolean }; worker: { pid: number; startedAt: string; at: string } | null; queues: Record<string, Record<string, number>>; smtpGateway: { configured: boolean; ok?: boolean; publicHost: string | null; publicPort: number; detail?: { metrics?: Record<string, number | string> } }; mcp: { configured: boolean; ok?: boolean; publicUrl: string | null }; publicUrl: string }
interface IncomingEventRow { id: string; source: string; externalId: string; status: string; attempts: number; lastError: string | null; recipients: string[]; rejectedRecipients: Array<{ recipient: string; reason: string }>; createdAt: string }

function General() {
  const t = useTranslations('settings')
  const tc = useTranslations('common')
  const { can, refresh } = useSession()
  const query = useApiQuery<Workspace>(['workspace'], '/workspace')
  const form = useForm({ initialValues: { name: '', allowRemoteImagesByDefault: false } })
  const save = useApiMutation((v: typeof form.values) => api('/workspace', { method: 'PATCH', body: { name: v.name, settings: { allowRemoteImagesByDefault: v.allowRemoteImagesByDefault } } }), { invalidate: [['workspace']], success: tc('saved'), onSuccess: () => refresh() })
  return (
    <QueryState query={query}>
      {(w) => (
        <Card maw={640}>
          <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
            <Stack>
              <TextInput label={t('workspaceName')} defaultValue={w.name} onChange={(e) => form.setFieldValue('name', e.currentTarget.value)} disabled={!can('settings:manage')} />
              <Text size="xs" c="dimmed">{t('slug')}: <Code>{w.slug}</Code></Text>
              <Switch label={t('remoteImages')} description={t('remoteImagesHint')} defaultChecked={w.settings.allowRemoteImagesByDefault} onChange={(e) => form.setFieldValue('allowRemoteImagesByDefault', e.currentTarget.checked)} disabled={!can('settings:manage')} />
              {can('settings:manage') && <Group justify="flex-end"><Button type="submit" loading={save.isPending} onClick={() => !form.values.name && form.setFieldValue('name', w.name)}>{tc('save')}</Button></Group>}
            </Stack>
          </form>
        </Card>
      )}
    </QueryState>
  )
}

function Members() {
  const t = useTranslations('settings')
  const tc = useTranslations('common')
  const { can, session } = useSession()
  const query = useApiQuery<Member[]>(['members'], can('members:manage') ? '/workspace/members' : null)
  const form = useForm({ initialValues: { email: '', fullName: '', role: 'operator' } })
  const add = useApiMutation((v: typeof form.values) => api<{ email: string; temporaryPassword?: string }>('/workspace/members', { body: v }), {
    invalidate: [['members']],
    onSuccess: (r) => { form.reset(); if (r.temporaryPassword) showSecretOnce({ title: t('memberAdded'), warning: t('tempPasswordOnce'), closeLabel: tc('iUnderstand'), rows: [{ label: t('email'), value: r.email }, { label: t('tempPassword'), value: r.temporaryPassword, secret: true }] }) },
  })
  const setRole = useApiMutation((v: { id: string; role: string }) => api(`/workspace/members/${v.id}`, { method: 'PATCH', body: { role: v.role } }), { invalidate: [['members']], success: tc('saved') })
  const remove = useApiMutation((id: string) => api(`/workspace/members/${id}`, { method: 'DELETE' }), { invalidate: [['members']], success: tc('deleted') })
  if (!can('members:manage')) return <Alert>{t('membersNoPermission')}</Alert>
  return (
    <Stack>
      <Card>
        <form onSubmit={form.onSubmit((v) => add.mutate(v))}>
          <Group align="flex-end">
            <TextInput label={t('email')} type="email" required {...form.getInputProps('email')} w={260} />
            <TextInput label={t('fullName')} {...form.getInputProps('fullName')} w={200} />
            <Select label={t('role')} data={WORKSPACE_ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: t(`roles.${r}`) }))} allowDeselect={false} {...form.getInputProps('role')} w={160} />
            <Button type="submit" loading={add.isPending}>{t('addMember')}</Button>
          </Group>
          <Text size="xs" c="dimmed" mt="xs">{t('rolesHelp')}</Text>
        </form>
      </Card>
      <Card p={0}>
        <QueryState query={query}>
          {(rows) => (
            <Table verticalSpacing="sm">
              <Table.Thead><Table.Tr><Table.Th>{t('email')}</Table.Th><Table.Th>{t('role')}</Table.Th><Table.Th>{t('lastLogin')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
              <Table.Tbody>{rows.map((m) => (
                <Table.Tr key={m.id}>
                  <Table.Td><Text size="sm" fw={600}>{m.email}</Text>{m.fullName && <Text size="xs" c="dimmed">{m.fullName}</Text>}</Table.Td>
                  <Table.Td w={200}>{m.role === 'owner' ? <Badge>{t('roles.owner')}</Badge> : <Select size="xs" data={WORKSPACE_ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: t(`roles.${r}`) }))} value={m.role} allowDeselect={false} onChange={(v) => v && setRole.mutate({ id: m.id, role: v })} />}</Table.Td>
                  <Table.Td><Text size="xs" c="dimmed">{fromNow(m.lastLoginAt)}</Text></Table.Td>
                  <Table.Td>{m.role !== 'owner' && m.userId !== session?.user.id && <ActionIcon variant="subtle" color="red" aria-label={tc('remove')} onClick={() => confirmAction({ title: t('removeMember'), message: t('removeMemberText', { email: m.email }), confirm: tc('remove'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate(m.id) })}><IconTrash size={16} /></ActionIcon>}</Table.Td>
                </Table.Tr>
              ))}</Table.Tbody>
            </Table>
          )}
        </QueryState>
      </Card>
    </Stack>
  )
}

function Security() {
  const t = useTranslations('settings')
  const form = useForm({ initialValues: { currentPassword: '', newPassword: '' }, validate: { newPassword: (v) => (v.length < 12 ? t('passwordLength') : null) } })
  const change = useApiMutation((v: typeof form.values) => api('/auth/password', { body: v }), { success: t('passwordChanged'), onSuccess: () => form.reset() })
  return (
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Card>
        <Title order={5} mb="sm">{t('changePassword')}</Title>
        <form onSubmit={form.onSubmit((v) => change.mutate(v))}>
          <Stack>
            <PasswordInput label={t('currentPassword')} required autoComplete="current-password" {...form.getInputProps('currentPassword')} />
            <PasswordInput label={t('newPassword')} required autoComplete="new-password" {...form.getInputProps('newPassword')} />
            <Group justify="flex-end"><Button type="submit" loading={change.isPending}>{t('updatePassword')}</Button></Group>
          </Stack>
        </form>
      </Card>
      <Card>
        <Title order={5} mb="sm">{t('securityModel')}</Title>
        <Stack gap={6}>{(['s1', 's2', 's3', 's4', 's5'] as const).map((k) => <Text key={k} size="sm">• {t(`securityPoints.${k}`)}</Text>)}</Stack>
      </Card>
    </SimpleGrid>
  )
}

function Localization() {
  const t = useTranslations('settings')
  const locale = useLocale()
  return (
    <Card maw={520}>
      <Stack>
        {/* A full reload also switches the text direction (Arabic) and relative-date language. */}
        <Select label={t('language')} data={locales.map((l) => ({ value: l, label: LOCALES[l].label }))} value={locale} allowDeselect={false} searchable onChange={async (v) => { if (v) { await setLocale(v); window.location.reload() } }} />
        <Text size="xs" c="dimmed">{t('languageHint')}</Text>
      </Stack>
    </Card>
  )
}

function SystemTab() {
  const t = useTranslations('settings')
  const query = useApiQuery<System>(['system'], '/system', { refetchInterval: 10_000 })
  return (
    <QueryState query={query}>
      {(s) => (
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
            <Card><Text size="xs" c="dimmed">{t('version')}</Text><Text fw={700}>{s.version}</Text></Card>
            <Card><Text size="xs" c="dimmed">Redis</Text><Badge color={s.redis.ok ? 'teal' : 'red'}>{s.redis.ok ? t('ok') : t('down')}</Badge></Card>
            <Card><Text size="xs" c="dimmed">{t('worker')}</Text>{s.worker ? <><Badge color="teal">{t('running')}</Badge><Text size="xs" c="dimmed" mt={4}>{t('heartbeat', { when: fromNow(s.worker.at) })}</Text></> : <Badge color="red">{t('noHeartbeat')}</Badge>}</Card>
            <Card><Text size="xs" c="dimmed">{t('smtpGateway')}</Text>{s.smtpGateway.configured ? <Badge color={s.smtpGateway.ok ? 'teal' : 'red'}>{s.smtpGateway.ok ? t('ok') : t('down')}</Badge> : <Badge color="gray">{t('notConfigured')}</Badge>}<Text size="xs" c="dimmed" mt={4} className="rn-mono">{s.smtpGateway.publicHost}:{s.smtpGateway.publicPort}</Text></Card>
          </SimpleGrid>
          <Card>
            <Title order={5} mb="sm">{t('queues')}</Title>
            <Table>
              <Table.Thead><Table.Tr><Table.Th>{t('queue')}</Table.Th>{['waiting', 'active', 'delayed', 'failed', 'completed'].map((k) => <Table.Th key={k}>{t(`queueStates.${k}`)}</Table.Th>)}</Table.Tr></Table.Thead>
              <Table.Tbody>{Object.entries(s.queues).map(([name, counts]) => <Table.Tr key={name}><Table.Td>{name}</Table.Td>{['waiting', 'active', 'delayed', 'failed', 'completed'].map((k) => <Table.Td key={k}>{counts[k] ?? 0}</Table.Td>)}</Table.Tr>)}</Table.Tbody>
            </Table>
          </Card>
          {s.smtpGateway.detail?.metrics && (
            <Card>
              <Title order={5} mb="sm">{t('gatewayMetrics')}</Title>
              <Group gap="xl">{Object.entries(s.smtpGateway.detail.metrics).map(([k, v]) => <Stack key={k} gap={0}><Text fw={700}>{String(v)}</Text><Text size="xs" c="dimmed">{k}</Text></Stack>)}</Group>
            </Card>
          )}
        </Stack>
      )}
    </QueryState>
  )
}

function Logs() {
  const t = useTranslations('settings')
  const [page, setPage] = useState(1)
  const [action, setAction] = useState('')
  const query = useApiQuery<Paginated<AuditEntry>>(['audit', page, action], '/audit-logs', { query: { page, action } })
  return (
    <Stack>
      <TextInput placeholder={t('filterAction')} value={action} onChange={(e) => { setAction(e.currentTarget.value); setPage(1) }} w={280} aria-label={t('filterAction')} />
      <Card p={0}>
        <QueryState query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title={t('noLogs')} />}>
          {(res) => (
            <>
              <Table.ScrollContainer minWidth={800}>
                <Table verticalSpacing="xs">
                  <Table.Thead><Table.Tr><Table.Th>{t('when')}</Table.Th><Table.Th>{t('action')}</Table.Th><Table.Th>{t('actor')}</Table.Th><Table.Th>{t('target')}</Table.Th><Table.Th>IP</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>{res.data.map((a) => <Table.Tr key={a.id}><Table.Td><Text size="xs">{formatDate(a.createdAt)}</Text></Table.Td><Table.Td><Code>{a.action}</Code></Table.Td><Table.Td><Text size="xs">{a.actorLabel ?? a.actorType}</Text></Table.Td><Table.Td><Text size="xs">{a.targetType ? `${a.targetType}:${a.targetId?.slice(0, 8)}` : '—'}</Text></Table.Td><Table.Td><Text size="xs">{a.ip}</Text></Table.Td></Table.Tr>)}</Table.Tbody>
                </Table>
              </Table.ScrollContainer>
              {res.meta.lastPage > 1 && <Group justify="center" p="sm"><Pagination size="sm" total={res.meta.lastPage} value={page} onChange={setPage} /></Group>}
            </>
          )}
        </QueryState>
      </Card>
    </Stack>
  )
}

function IncomingEvents() {
  const t = useTranslations('settings')
  const [status, setStatus] = useState<string | null>(null)
  const query = useApiQuery<Paginated<IncomingEventRow>>(['incoming-events', status], '/incoming-events', { query: { status } })
  const retry = useApiMutation((id: string) => api(`/incoming-events/${id}/retry`, { method: 'POST' }), { invalidate: [['incoming-events']], success: t('retryQueued') })
  return (
    <Stack>
      <Text size="sm" c="dimmed">{t('eventsHelp')}</Text>
      <Select w={220} clearable placeholder={t('allStatuses')} data={['pending', 'processing', 'processed', 'ignored', 'failed', 'dead']} value={status} onChange={setStatus} aria-label={t('allStatuses')} />
      <Card p={0}>
        <QueryState query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title={t('noEvents')} />}>
          {(res) => (
            <Table.ScrollContainer minWidth={900}>
              <Table verticalSpacing="xs">
                <Table.Thead><Table.Tr><Table.Th>{t('when')}</Table.Th><Table.Th>{t('source')}</Table.Th><Table.Th>{t('recipients')}</Table.Th><Table.Th>{t('statusCol')}</Table.Th><Table.Th>{t('attempts')}</Table.Th><Table.Th>{t('error')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                <Table.Tbody>{res.data.map((e) => (
                  <Table.Tr key={e.id}>
                    <Table.Td><Text size="xs">{formatDate(e.createdAt)}</Text></Table.Td>
                    <Table.Td><Badge variant="outline">{e.source}</Badge></Table.Td>
                    <Table.Td><Text size="xs">{e.recipients.join(', ')}</Text>{e.rejectedRecipients.length > 0 && <Text size="xs" c="orange">{t('rejected', { list: e.rejectedRecipients.map((r) => `${r.recipient} (${r.reason})`).join(', ') })}</Text>}</Table.Td>
                    <Table.Td><StatusBadge status={e.status} /></Table.Td>
                    <Table.Td>{e.attempts}</Table.Td>
                    <Table.Td maw={280}><Text size="xs" c="red" lineClamp={2}>{e.lastError}</Text></Table.Td>
                    <Table.Td>{(e.status === 'failed' || e.status === 'dead') && <ActionIcon variant="subtle" aria-label={t('retry')} onClick={() => retry.mutate(e.id)}><IconRefresh size={16} /></ActionIcon>}</Table.Td>
                  </Table.Tr>
                ))}</Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
        </QueryState>
      </Card>
    </Stack>
  )
}

function Settings() {
  const t = useTranslations('settings')
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const tab = params.get('tab') ?? 'general'
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/team" />
      <Tabs value={tab} onChange={(v) => v && router.replace(`${pathname}?tab=${v}`, { scroll: false })} keepMounted={false}>
        <Tabs.List mb="md">
          {['general', 'members', 'assistant', 'security', 'localization', 'system', 'events', 'logs'].map((k) => <Tabs.Tab key={k} value={k}>{t(`tabs.${k}`)}</Tabs.Tab>)}
        </Tabs.List>
        <Tabs.Panel value="general"><General /></Tabs.Panel>
        <Tabs.Panel value="members"><Members /></Tabs.Panel>
        <Tabs.Panel value="assistant"><AssistantSettings /></Tabs.Panel>
        <Tabs.Panel value="security"><Security /></Tabs.Panel>
        <Tabs.Panel value="localization"><Localization /></Tabs.Panel>
        <Tabs.Panel value="system"><SystemTab /></Tabs.Panel>
        <Tabs.Panel value="events"><IncomingEvents /></Tabs.Panel>
        <Tabs.Panel value="logs"><Logs /></Tabs.Panel>
      </Tabs>
    </>
  )
}

export default function SettingsPage() {
  return <Suspense><Settings /></Suspense>
}
