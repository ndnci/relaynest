'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { Alert, Badge, Button, Card, Group, Menu, Modal, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea, Title, ActionIcon } from '@mantine/core'
import { IconDots, IconDownload, IconInbox, IconKey, IconPlus, IconRefresh, IconServer, IconTrash, IconCloudUpload } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { ProviderSelect } from '@/components/provider-select'
import { confirmAction } from '@/components/confirm'
import { showSecretOnce } from '@/components/secret-once'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api, downloadUrl } from '@/lib/api'
import type { Endpoint, Mailbox } from '@/lib/types'
import { fromNow } from '@/lib/format'

interface ImapCredentials { username: string; password: string; endpoints: { imap?: Endpoint; smtpSubmission?: Endpoint } }

function CreateMailboxModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('mailboxes')
  const tc = useTranslations('common')
  const form = useForm({ initialValues: { name: '', description: '', backend: 'relaynest', mailboxProviderId: null as string | null, externalAddress: '', syncFolder: 'INBOX' } })
  const create = useApiMutation((v: typeof form.values) => api('/mailboxes', { body: { ...v, description: v.description || null, externalAddress: v.externalAddress || null, mailboxProviderId: v.backend === 'external' ? v.mailboxProviderId : null } }), {
    invalidate: [['mailboxes']], success: t('created'), onSuccess: () => { form.reset(); onClose() },
  })
  return (
    <Modal opened={opened} onClose={onClose} title={t('createTitle')} size="lg">
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <TextInput label={t('name')} placeholder="recruitment" required {...form.getInputProps('name')} />
          <Textarea label={t('descriptionField')} autosize minRows={2} {...form.getInputProps('description')} />
          <SegmentedControl data={[{ value: 'relaynest', label: t('backendRelaynest') }, { value: 'external', label: t('backendExternal') }]} {...form.getInputProps('backend')} />
          {form.values.backend === 'relaynest' ? (
            <Alert color="blue">{t('relaynestInfo')}</Alert>
          ) : (
            <>
              <Alert color="grape">{t('externalInfo')}</Alert>
              <ProviderSelect kind="mailbox" label={t('mailboxProvider')} required {...form.getInputProps('mailboxProviderId')} />
              <TextInput label={t('externalAddress')} description={t('externalAddressHint')} type="email" {...form.getInputProps('externalAddress')} />
              <TextInput label={t('syncFolder')} description={t('syncFolderHint')} {...form.getInputProps('syncFolder')} />
            </>
          )}
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

export default function MailboxesPage() {
  const t = useTranslations('mailboxes')
  const tc = useTranslations('common')
  const { can } = useSession()
  const admin = can('mailboxes:write')
  const [opened, modal] = useDisclosure()
  const query = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const showImap = (title: string, c: ImapCredentials) =>
    showSecretOnce({
      title,
      warning: t('imapOnce'),
      closeLabel: tc('iUnderstand'),
      rows: [
        { label: t('imapHost'), value: c.endpoints.imap ? `${c.endpoints.imap.host}:${c.endpoints.imap.port} (${c.endpoints.imap.security})` : '—' },
        ...(c.endpoints.smtpSubmission ? [{ label: t('submissionHost'), value: `${c.endpoints.smtpSubmission.host}:${c.endpoints.smtpSubmission.port} (${c.endpoints.smtpSubmission.security})` }] : []),
        { label: t('username'), value: c.username },
        { label: t('password'), value: c.password, secret: true },
      ],
    })
  const provision = useApiMutation((id: string) => api<ImapCredentials>(`/mailboxes/${id}/provision`, { method: 'POST' }), { invalidate: [['mailboxes']], onSuccess: (c) => showImap(t('provisioned'), c) })
  const rotate = useApiMutation((id: string) => api<ImapCredentials>(`/mailboxes/${id}/imap-password`, { method: 'POST' }), { onSuccess: (c) => showImap(t('rotated'), c) })
  const sync = useApiMutation((id: string) => api(`/mailboxes/${id}/sync`, { method: 'POST' }), { invalidate: [['mailboxes']], success: t('syncStarted') })
  const syncAliases = useApiMutation((id: string) => api(`/mailboxes/${id}/aliases/sync`, { method: 'POST' }), { success: t('aliasesSynced') })
  const remove = useApiMutation((v: { id: string; deprovision: boolean }) => api(`/mailboxes/${v.id}?deprovision=${v.deprovision}`, { method: 'DELETE' }), { invalidate: [['mailboxes']], success: tc('deleted') })

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/mailboxes" actions={admin && <Button leftSection={<IconPlus size={16} />} onClick={modal.open}>{t('create')}</Button>} />
      <CreateMailboxModal opened={opened} onClose={modal.close} />
      <QueryState query={query} isEmpty={(d) => d.length === 0} empty={<Card><EmptyState icon={<IconInbox size={24} />} title={t('emptyTitle')} description={t('emptyText')} /></Card>}>
        {(rows) => (
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {rows.map((m) => {
              const caps = m.provider?.capabilities ?? {}
              return (
                <Card key={m.id}>
                  <Group justify="space-between" align="flex-start" wrap="nowrap">
                    <Stack gap={2} className="min-w-0">
                      <Title order={4} className="truncate">{m.name}</Title>
                      {m.description && <Text size="sm" c="dimmed" lineClamp={2}>{m.description}</Text>}
                    </Stack>
                    <Menu position="bottom-end" withinPortal>
                      <Menu.Target><ActionIcon variant="subtle" aria-label={tc('actions')}><IconDots size={18} /></ActionIcon></Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item component={Link} href={`/inbox?mailboxId=${m.id}`} leftSection={<IconInbox size={14} />}>{t('openInbox')}</Menu.Item>
                        <Menu.Item component="a" href={downloadUrl(`/mailboxes/${m.id}/export`)} leftSection={<IconDownload size={14} />}>{t('export')}</Menu.Item>
                        {admin && m.backend === 'external' && caps.provisionMailboxes && !m.externalId && <Menu.Item leftSection={<IconCloudUpload size={14} />} onClick={() => provision.mutate(m.id)}>{t('provision')}</Menu.Item>}
                        {admin && m.externalId && caps.imapAccess && caps.provisionMailboxes && <Menu.Item leftSection={<IconKey size={14} />} onClick={() => rotate.mutate(m.id)}>{t('rotateImap')}</Menu.Item>}
                        {admin && m.externalId && caps.manageAliases && <Menu.Item leftSection={<IconRefresh size={14} />} onClick={() => syncAliases.mutate(m.id)}>{t('syncAliases')}</Menu.Item>}
                        {admin && caps.syncMessages && <Menu.Item leftSection={<IconRefresh size={14} />} onClick={() => sync.mutate(m.id)}>{t('syncNow')}</Menu.Item>}
                        {admin && <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={() => confirmAction({ title: t('deleteTitle'), message: m.externalId ? t('deleteExternalText') : t('deleteText'), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate({ id: m.id, deprovision: Boolean(m.externalId) }) })}>{tc('delete')}</Menu.Item>}
                      </Menu.Dropdown>
                    </Menu>
                  </Group>
                  <Group gap={6} mt="sm">
                    <Badge color={m.backend === 'relaynest' ? 'blue' : 'grape'} leftSection={<IconServer size={12} />}>{m.backend === 'relaynest' ? t('backendRelaynest') : m.provider?.name ?? t('backendExternal')}</Badge>
                    {caps.imapAccess && m.externalId ? <Badge color="teal">{t('imapAvailable')}</Badge> : <Badge color="gray">{t('noImap')}</Badge>}
                  </Group>
                  <Group mt="md" gap="xl">
                    <Stack gap={0}><Text fw={700} fz="xl">{m.messageCount}</Text><Text size="xs" c="dimmed">{t('messages')}</Text></Stack>
                    <Stack gap={0}><Text fw={700} fz="xl" c={m.unreadCount ? 'nest' : undefined}>{m.unreadCount}</Text><Text size="xs" c="dimmed">{t('unread')}</Text></Stack>
                  </Group>
                  <Text size="xs" c="dimmed" mt="md">{t('routedFrom')}</Text>
                  <Group gap={4} mt={4}>{m.identities.length ? m.identities.map((i) => <Badge key={i.id} variant="outline" size="sm">{i.address}</Badge>) : <Text size="xs" c="dimmed">{t('noIdentities')}</Text>}</Group>
                  {m.syncState.lastSyncAt && <Text size="xs" c={m.syncState.lastError ? 'red' : 'dimmed'} mt="sm">{m.syncState.lastError ? t('syncError', { error: m.syncState.lastError }) : t('lastSync', { when: fromNow(m.syncState.lastSyncAt) })}</Text>}
                  {m.externalId && m.provider?.endpoints?.imap && <Text size="xs" c="dimmed" mt={4} className="rn-mono">IMAP {m.provider.endpoints.imap.host}:{m.provider.endpoints.imap.port} · {m.externalAddress}</Text>}
                </Card>
              )
            })}
          </SimpleGrid>
        )}
      </QueryState>
    </>
  )
}
