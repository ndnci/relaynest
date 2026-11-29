'use client'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { ActionIcon, Alert, Badge, Button, Card, Group, Modal, NumberInput, SimpleGrid, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core'
import { IconAlertTriangle, IconPlus, IconTrash, IconPlayerPlay } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { QueryState } from '@/components/query-state'
import { ProviderSelect } from '@/components/provider-select'
import { MailboxSelect } from '@/components/mailbox-select'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import { formatBytes, formatDate } from '@/lib/format'

interface Policy { id: string; name: string; mailboxId: string | null; deleteMessagesAfterDays: number | null; deleteAttachmentsAfterDays: number | null; includeOutbound: boolean; enabled: boolean; lastRunAt: string | null }
interface StorageInfo {
  backend: { connectionId: string | null; providerKey: string; name: string; location: string; isLocal: boolean }
  health: { ok: boolean; message?: string; latencyMs: number }
  usage: Array<{ kind: string; objects: number; bytes: number }>
  ingressBuffers: Array<{ connectionId: string; name: string; bucket: string | null; region: string; deleteAfterStore: boolean }>
  retentionPolicies: Policy[]
}

function PolicyModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('storage')
  const tc = useTranslations('common')
  const form = useForm({ initialValues: { name: '', mailboxId: null as string | null, deleteMessagesAfterDays: '' as number | '', deleteAttachmentsAfterDays: '' as number | '', includeOutbound: false, enabled: true } })
  const create = useApiMutation((v: typeof form.values) => api('/retention-policies', { body: { ...v, deleteMessagesAfterDays: v.deleteMessagesAfterDays || null, deleteAttachmentsAfterDays: v.deleteAttachmentsAfterDays || null } }), { invalidate: [['storage']], success: tc('saved'), onSuccess: () => { form.reset(); onClose() } })
  return (
    <Modal opened={opened} onClose={onClose} title={t('policyTitle')}>
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <TextInput label={tc('name')} required {...form.getInputProps('name')} />
          <MailboxSelect label={t('policyMailbox')} placeholder={t('allMailboxes')} {...form.getInputProps('mailboxId')} />
          <NumberInput label={t('deleteMessagesAfter')} description={t('keepForeverHint')} min={1} {...form.getInputProps('deleteMessagesAfterDays')} />
          <NumberInput label={t('deleteAttachmentsAfter')} min={1} {...form.getInputProps('deleteAttachmentsAfterDays')} />
          <Switch label={t('includeOutbound')} {...form.getInputProps('includeOutbound', { type: 'checkbox' })} />
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

export default function StoragePage() {
  const t = useTranslations('storage')
  const tc = useTranslations('common')
  const { can } = useSession()
  const admin = can('storage:manage')
  const [opened, modal] = useDisclosure()
  const query = useApiQuery<StorageInfo>(['storage'], '/storage')
  const setDefault = useApiMutation((providerConnectionId: string | null) => api('/storage/default', { method: 'PUT', body: { providerConnectionId } }), { invalidate: [['storage']], success: t('defaultChanged') })
  const togglePolicy = useApiMutation((p: Policy) => api(`/retention-policies/${p.id}`, { method: 'PUT', body: { ...p, enabled: !p.enabled } }), { invalidate: [['storage']] })
  const removePolicy = useApiMutation((id: string) => api(`/retention-policies/${id}`, { method: 'DELETE' }), { invalidate: [['storage']], success: tc('deleted') })
  const run = useApiMutation(() => api<{ deletedMessages: number; deletedAttachments: number; purged: number }>('/retention/run', { method: 'POST' }), { invalidate: [['storage']], success: t('retentionRan') })
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/storage" />
      <PolicyModal opened={opened} onClose={modal.close} />
      <QueryState query={query}>
        {(s) => (
          <Stack>
            {s.backend.isLocal && (
              <Alert color="orange" icon={<IconAlertTriangle size={18} />} title={t('localWarningTitle')}>
                <Text size="sm">{t('localWarning1')}</Text>
                <Text size="sm" mt={4}>{t('localWarning2')}</Text>
                <Text size="sm" mt={4}>{t('localWarning3')}</Text>
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              <Card>
                <Title order={5} mb="sm">{t('backend')}</Title>
                <Stack gap={6}>
                  <Group gap={6}><Text fw={600}>{s.backend.name}</Text><Badge variant="outline">{s.backend.providerKey}</Badge><Badge color={s.health.ok ? 'teal' : 'red'}>{s.health.ok ? t('healthy') : t('unhealthy')}</Badge></Group>
                  <Text size="sm" className="rn-mono">{s.backend.location}</Text>
                  {s.health.message && <Text size="xs" c="dimmed">{s.health.message}</Text>}
                  <ProviderSelect kind="storage" label={t('defaultBackend')} description={t('defaultBackendHint')} placeholder={t('builtinLocal')} value={s.backend.connectionId} onChange={(v) => setDefault.mutate(v)} disabled={!admin} />
                </Stack>
              </Card>
              <Card>
                <Title order={5} mb="sm">{t('usage')}</Title>
                <Table>
                  <Table.Thead><Table.Tr><Table.Th>{t('kind')}</Table.Th><Table.Th>{t('objects')}</Table.Th><Table.Th>{t('size')}</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>{s.usage.length === 0 ? <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed">{t('noObjects')}</Text></Table.Td></Table.Tr> : s.usage.map((u) => <Table.Tr key={u.kind}><Table.Td>{t.has(`kinds.${u.kind}`) ? t(`kinds.${u.kind}`) : u.kind}</Table.Td><Table.Td>{u.objects}</Table.Td><Table.Td>{formatBytes(u.bytes)}</Table.Td></Table.Tr>)}</Table.Tbody>
                </Table>
              </Card>
            </SimpleGrid>
            <Card>
              <Title order={5} mb="xs">{t('ingress')}</Title>
              <Text size="sm" c="dimmed" mb="sm">{t('ingressHelp')}</Text>
              {s.ingressBuffers.length === 0 ? <Text size="sm" c="dimmed">{t('noIngress')}</Text> : (
                <Table>
                  <Table.Tbody>{s.ingressBuffers.map((b) => <Table.Tr key={b.connectionId}><Table.Td>{b.name}</Table.Td><Table.Td className="rn-mono">{b.bucket ?? t('notProvisioned')}</Table.Td><Table.Td>{b.region}</Table.Td><Table.Td>{b.deleteAfterStore ? t('deletedAfterStore') : t('keptInBucket')}</Table.Td></Table.Tr>)}</Table.Tbody>
                </Table>
              )}
            </Card>
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={5}>{t('retention')}</Title>
                {admin && <Group><Button size="xs" variant="light" leftSection={<IconPlayerPlay size={14} />} loading={run.isPending} onClick={() => run.mutate(undefined)}>{t('runNow')}</Button><Button size="xs" leftSection={<IconPlus size={14} />} onClick={modal.open}>{t('addPolicy')}</Button></Group>}
              </Group>
              <Text size="sm" c="dimmed" mb="sm">{t('retentionHelp')}</Text>
              {s.retentionPolicies.length === 0 ? <Text size="sm">{t('keepForever')}</Text> : (
                <Table>
                  <Table.Thead><Table.Tr><Table.Th>{tc('name')}</Table.Th><Table.Th>{t('messagesCol')}</Table.Th><Table.Th>{t('attachmentsCol')}</Table.Th><Table.Th>{t('lastRun')}</Table.Th><Table.Th>{tc('enabled')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                  <Table.Tbody>{s.retentionPolicies.map((p) => (
                    <Table.Tr key={p.id}>
                      <Table.Td>{p.name}</Table.Td>
                      <Table.Td>{p.deleteMessagesAfterDays ? t('days', { count: p.deleteMessagesAfterDays }) : t('forever')}</Table.Td>
                      <Table.Td>{p.deleteAttachmentsAfterDays ? t('days', { count: p.deleteAttachmentsAfterDays }) : t('forever')}</Table.Td>
                      <Table.Td>{formatDate(p.lastRunAt)}</Table.Td>
                      <Table.Td><Switch checked={p.enabled} disabled={!admin} onChange={() => togglePolicy.mutate(p)} aria-label={tc('enabled')} /></Table.Td>
                      <Table.Td>{admin && <ActionIcon variant="subtle" color="red" aria-label={tc('delete')} onClick={() => confirmAction({ title: t('deletePolicy'), message: t('deletePolicyText'), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => removePolicy.mutate(p.id) })}><IconTrash size={16} /></ActionIcon>}</Table.Td>
                    </Table.Tr>
                  ))}</Table.Tbody>
                </Table>
              )}
            </Card>
          </Stack>
        )}
      </QueryState>
    </>
  )
}
