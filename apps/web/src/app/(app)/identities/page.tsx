'use client'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { ActionIcon, Badge, Button, Card, Group, Modal, NumberInput, Select, Stack, Switch, Table, Tabs, TagsInput, Text, TextInput, Tooltip } from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { MailboxSelect } from '@/components/mailbox-select'
import { IdentitySelect } from '@/components/identity-select'
import { ProviderSelect } from '@/components/provider-select'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Alias, Domain, Identity, Mailbox, RoutingRule } from '@/lib/types'

const MODES = ['send_receive', 'send_only', 'receive_only', 'disabled'] as const

function IdentityModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('identities')
  const tc = useTranslations('common')
  const form = useForm({ initialValues: { address: '', displayName: '', mode: 'send_receive', mailboxId: null as string | null, createMailbox: '', sendingProviderId: null as string | null } })
  const create = useApiMutation((v: typeof form.values) => api('/identities', { body: { ...v, displayName: v.displayName || null, createMailbox: v.mailboxId ? null : v.createMailbox || null } }), {
    invalidate: [['identities'], ['mailboxes']],
    success: t('created'),
    onSuccess: () => { form.reset(); onClose() },
  })
  return (
    <Modal opened={opened} onClose={onClose} title={t('createTitle')} size="lg">
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <Text size="sm" c="dimmed">{t('createHelp')}</Text>
          <TextInput label={t('address')} placeholder="jobs@example.com" required type="email" {...form.getInputProps('address')} />
          <TextInput label={t('displayName')} {...form.getInputProps('displayName')} />
          <Select label={t('mode')} data={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} allowDeselect={false} {...form.getInputProps('mode')} />
          <MailboxSelect label={t('mailbox')} description={t('mailboxHint')} {...form.getInputProps('mailboxId')} />
          {!form.values.mailboxId && <TextInput label={t('newMailbox')} description={t('newMailboxHint')} placeholder="recruitment" {...form.getInputProps('createMailbox')} />}
          <ProviderSelect kind="email" capability="canSend" label={t('sendingOverride')} description={t('sendingOverrideHint')} {...form.getInputProps('sendingProviderId')} />
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

function AliasModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('identities')
  const tc = useTranslations('common')
  const form = useForm({ initialValues: { address: '', identityId: null as string | null, mailboxId: null as string | null, forwardTo: [] as string[] } })
  const create = useApiMutation((v: typeof form.values) => api('/aliases', { body: v }), { invalidate: [['aliases'], ['identities']], success: t('aliasCreated'), onSuccess: () => { form.reset(); onClose() } })
  return (
    <Modal opened={opened} onClose={onClose} title={t('aliasCreateTitle')}>
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <TextInput label={t('address')} placeholder="careers@example.com" required type="email" {...form.getInputProps('address')} />
          <IdentitySelect label={t('aliasIdentity')} description={t('aliasIdentityHint')} {...form.getInputProps('identityId')} />
          <MailboxSelect label={t('aliasMailbox')} description={t('aliasMailboxHint')} {...form.getInputProps('mailboxId')} />
          <TagsInput label={t('forwardTo')} description={t('forwardToHint')} maxTags={10} {...form.getInputProps('forwardTo')} />
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

function RuleModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('identities')
  const tc = useTranslations('common')
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const form = useForm({ initialValues: { domainId: null as string | null, matchType: 'local_part_prefix', pattern: '', mailboxId: '', priority: 100 } })
  const create = useApiMutation((v: typeof form.values) => api('/routing-rules', { body: v }), { invalidate: [['rules']], success: t('ruleCreated'), onSuccess: () => { form.reset(); onClose() } })
  return (
    <Modal opened={opened} onClose={onClose} title={t('ruleCreateTitle')}>
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <Select label={t('ruleDomain')} clearable data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))} {...form.getInputProps('domainId')} />
          <Select label={t('matchType')} allowDeselect={false} data={['exact', 'local_part_prefix', 'regex'].map((m) => ({ value: m, label: t(`matchTypes.${m}`) }))} {...form.getInputProps('matchType')} />
          <TextInput label={t('pattern')} required {...form.getInputProps('pattern')} />
          <MailboxSelect label={t('mailbox')} required {...form.getInputProps('mailboxId')} />
          <NumberInput label={t('priority')} description={t('priorityHint')} min={0} max={10000} {...form.getInputProps('priority')} />
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

export default function IdentitiesPage() {
  const t = useTranslations('identities')
  const tc = useTranslations('common')
  const { can } = useSession()
  const admin = can('identities:write')
  const [identityOpened, identityModal] = useDisclosure()
  const [aliasOpened, aliasModal] = useDisclosure()
  const [ruleOpened, ruleModal] = useDisclosure()
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const aliases = useApiQuery<Alias[]>(['aliases'], '/aliases')
  const rules = useApiQuery<RoutingRule[]>(['rules'], '/routing-rules')
  const mailboxes = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const mailboxName = (id: string | null) => mailboxes.data?.find((m) => m.id === id)?.name ?? '—'
  const identityAddress = (id: string | null) => identities.data?.find((i) => i.id === id)?.address ?? '—'
  const updateIdentity = useApiMutation(({ id, ...body }: { id: string } & Record<string, unknown>) => api(`/identities/${id}`, { method: 'PATCH', body }), { invalidate: [['identities']], success: tc('saved') })
  const removeIdentity = useApiMutation((id: string) => api(`/identities/${id}`, { method: 'DELETE' }), { invalidate: [['identities']], success: tc('deleted') })
  const updateAlias = useApiMutation(({ id, ...body }: { id: string } & Record<string, unknown>) => api(`/aliases/${id}`, { method: 'PATCH', body }), { invalidate: [['aliases']] })
  const removeAlias = useApiMutation((id: string) => api(`/aliases/${id}`, { method: 'DELETE' }), { invalidate: [['aliases'], ['identities']], success: tc('deleted') })
  const removeRule = useApiMutation((id: string) => api(`/routing-rules/${id}`, { method: 'DELETE' }), { invalidate: [['rules']], success: tc('deleted') })

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/addresses" />
      <IdentityModal opened={identityOpened} onClose={identityModal.close} />
      <AliasModal opened={aliasOpened} onClose={aliasModal.close} />
      <RuleModal opened={ruleOpened} onClose={ruleModal.close} />
      <Tabs defaultValue="identities">
        <Tabs.List mb="md">
          <Tabs.Tab value="identities">{t('tabIdentities')}</Tabs.Tab>
          <Tabs.Tab value="aliases">{t('tabAliases')}</Tabs.Tab>
          <Tabs.Tab value="rules">{t('tabRules')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="identities">
          <Group justify="flex-end" mb="sm">{admin && <Button leftSection={<IconPlus size={16} />} onClick={identityModal.open}>{t('create')}</Button>}</Group>
          <Card p={0}>
            <QueryState query={identities} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('emptyTitle')} description={t('emptyText')} />}>
              {(rows) => (
                <Table.ScrollContainer minWidth={820}>
                  <Table verticalSpacing="sm">
                    <Table.Thead><Table.Tr><Table.Th>{t('address')}</Table.Th><Table.Th>{t('mode')}</Table.Th><Table.Th>{t('mailbox')}</Table.Th><Table.Th>{t('aliases')}</Table.Th><Table.Th>{t('smtp')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                    <Table.Tbody>
                      {rows.map((i) => (
                        <Table.Tr key={i.id}>
                          <Table.Td><Text fw={600} size="sm">{i.address}</Text>{i.displayName && <Text size="xs" c="dimmed">{i.displayName}</Text>}</Table.Td>
                          <Table.Td w={200}><Select size="xs" disabled={!admin} allowDeselect={false} data={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} value={i.mode} onChange={(v) => v && updateIdentity.mutate({ id: i.id, mode: v })} /></Table.Td>
                          <Table.Td w={200}><MailboxSelect size="xs" disabled={!admin} value={i.mailboxId} onChange={(v) => updateIdentity.mutate({ id: i.id, mailboxId: v })} placeholder={t('noMailbox')} /></Table.Td>
                          <Table.Td><Group gap={4}>{(i.aliases ?? []).map((a) => <Badge key={a.id} variant="outline" size="sm">{a.address}</Badge>)}</Group></Table.Td>
                          <Table.Td><Text size="sm">{i.activeSmtpCredentials ?? 0}</Text></Table.Td>
                          <Table.Td>{admin && <Tooltip label={tc('delete')}><ActionIcon variant="subtle" color="red" aria-label={tc('delete')} onClick={() => confirmAction({ title: t('deleteTitle'), message: t('deleteText', { address: i.address }), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => removeIdentity.mutate(i.id) })}><IconTrash size={16} /></ActionIcon></Tooltip>}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              )}
            </QueryState>
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="aliases">
          <Group justify="flex-end" mb="sm">{admin && <Button leftSection={<IconPlus size={16} />} onClick={aliasModal.open}>{t('aliasCreate')}</Button>}</Group>
          <Card p={0}>
            <QueryState query={aliases} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('aliasEmpty')} description={t('aliasEmptyText')} />}>
              {(rows) => (
                <Table verticalSpacing="sm">
                  <Table.Thead><Table.Tr><Table.Th>{t('address')}</Table.Th><Table.Th>{t('destination')}</Table.Th><Table.Th>{t('forwardTo')}</Table.Th><Table.Th>{tc('enabled')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {rows.map((a) => (
                      <Table.Tr key={a.id}>
                        <Table.Td><Text size="sm" fw={600}>{a.address}</Text></Table.Td>
                        <Table.Td><Text size="sm">{a.identityId ? identityAddress(a.identityId) : mailboxName(a.mailboxId)}</Text></Table.Td>
                        <Table.Td><Text size="sm">{a.forwardTo.join(', ') || '—'}</Text></Table.Td>
                        <Table.Td><Switch disabled={!admin} checked={a.enabled} onChange={(e) => updateAlias.mutate({ id: a.id, enabled: e.currentTarget.checked })} aria-label={tc('enabled')} /></Table.Td>
                        <Table.Td>{admin && <ActionIcon variant="subtle" color="red" aria-label={tc('delete')} onClick={() => removeAlias.mutate(a.id)}><IconTrash size={16} /></ActionIcon>}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
            </QueryState>
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="rules">
          <Group justify="space-between" mb="sm"><Text size="sm" c="dimmed" maw={640}>{t('rulesHelp')}</Text>{can('mailboxes:write') && <Button leftSection={<IconPlus size={16} />} onClick={ruleModal.open}>{t('ruleCreate')}</Button>}</Group>
          <Card p={0}>
            <QueryState query={rules} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('rulesEmpty')} />}>
              {(rows) => (
                <Table verticalSpacing="sm">
                  <Table.Thead><Table.Tr><Table.Th>{t('priority')}</Table.Th><Table.Th>{t('matchType')}</Table.Th><Table.Th>{t('pattern')}</Table.Th><Table.Th>{t('mailbox')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {rows.map((r) => (
                      <Table.Tr key={r.id}>
                        <Table.Td>{r.priority}</Table.Td>
                        <Table.Td>{t(`matchTypes.${r.matchType}`)}</Table.Td>
                        <Table.Td><Text className="rn-mono">{r.pattern}</Text></Table.Td>
                        <Table.Td>{mailboxName(r.mailboxId)}</Table.Td>
                        <Table.Td>{can('mailboxes:write') && <ActionIcon variant="subtle" color="red" aria-label={tc('delete')} onClick={() => removeRule.mutate(r.id)}><IconTrash size={16} /></ActionIcon>}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
            </QueryState>
          </Card>
        </Tabs.Panel>
      </Tabs>
    </>
  )
}
