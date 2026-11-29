'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { ActionIcon, Alert, Badge, Button, Card, Group, Menu, Modal, NumberInput, PasswordInput, Radio, SimpleGrid, Stack, Table, Text, TextInput } from '@mantine/core'
import { IconDots, IconKey, IconPlus, IconPlugConnected, IconRefresh, IconBan, IconInfoCircle } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { IdentitySelect } from '@/components/identity-select'
import { confirmAction } from '@/components/confirm'
import { showSecretOnce } from '@/components/secret-once'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Identity, SmtpCredential } from '@/lib/types'
import { fromNow } from '@/lib/format'

interface ListResponse { gateway: { host: string; port: number; security: string }; credentials: SmtpCredential[] }
interface SecretResponse { credential: SmtpCredential; password: string }

function useShowCredential() {
  const t = useTranslations('smtp')
  const tc = useTranslations('common')
  return (title: string, r: SecretResponse) =>
    showSecretOnce({
      title,
      warning: t('passwordOnce'),
      closeLabel: tc('iUnderstand'),
      rows: [
        { label: t('host'), value: r.credential.endpoint.host ?? '' },
        { label: t('port'), value: String(r.credential.endpoint.port ?? '') },
        { label: t('security'), value: (r.credential.endpoint.security ?? '').toUpperCase() },
        { label: t('username'), value: r.credential.username },
        { label: t('password'), value: r.password, secret: true },
      ],
      footer: <Text size="xs" c="dimmed">{r.credential.type === 'gateway' ? t('gatewayReachability') : t('nativeNote')}</Text>,
    })
}

function CreateModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('smtp')
  const tc = useTranslations('common')
  const show = useShowCredential()
  const form = useForm({ initialValues: { identityId: '', type: 'gateway', name: '', rateLimitPerHour: 500 } })
  const create = useApiMutation((v: typeof form.values) => api<SecretResponse>('/smtp-credentials', { body: { ...v, rateLimitPerHour: v.type === 'gateway' ? v.rateLimitPerHour : undefined } }), {
    invalidate: [['smtp'], ['identities']],
    onSuccess: (r) => { form.reset(); onClose(); show(t('createdTitle'), r) },
  })
  return (
    <Modal opened={opened} onClose={onClose} title={t('createTitle')} size="lg">
      <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
        <Stack>
          <IdentitySelect sendOnly label={t('identity')} required {...form.getInputProps('identityId')} />
          <TextInput label={t('name')} placeholder={t('namePlaceholder')} required {...form.getInputProps('name')} />
          <Radio.Group label={t('type')} {...form.getInputProps('type')}>
            <Stack gap="sm" mt={6}>
              <Radio value="gateway" label={t('gateway')} description={t('gatewayHint')} />
              <Radio value="native" label={t('native')} description={t('nativeHint')} />
            </Stack>
          </Radio.Group>
          {form.values.type === 'gateway' && <NumberInput label={t('rateLimit')} min={1} max={100000} {...form.getInputProps('rateLimitPerHour')} />}
          {form.values.type === 'native' && <Alert color="orange" icon={<IconInfoCircle size={18} />}>{t('nativeWarning')}</Alert>}
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
        </Stack>
      </form>
    </Modal>
  )
}

export default function SmtpPage() {
  const t = useTranslations('smtp')
  const tc = useTranslations('common')
  const { can } = useSession()
  const [opened, modal] = useDisclosure()
  const [testing, setTesting] = useState<SmtpCredential | null>(null)
  const [password, setPassword] = useState('')
  const [testResult, setTestResult] = useState<{ ok: boolean; message?: string; latencyMs: number; host: string; port: number } | null>(null)
  const show = useShowCredential()
  const query = useApiQuery<ListResponse>(['smtp'], '/smtp-credentials')
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const address = (id: string) => identities.data?.find((i) => i.id === id)?.address ?? '—'
  const rotate = useApiMutation((id: string) => api<SecretResponse>(`/smtp-credentials/${id}/rotate`, { method: 'POST' }), { invalidate: [['smtp']], onSuccess: (r) => show(t('rotatedTitle'), r) })
  const revoke = useApiMutation((id: string) => api(`/smtp-credentials/${id}/revoke`, { method: 'POST' }), { invalidate: [['smtp']], success: t('revoked') })
  const test = useApiMutation((v: { id: string; password: string }) => api<NonNullable<typeof testResult>>(`/smtp-credentials/${v.id}/test`, { body: { password: v.password } }), { onSuccess: setTestResult })

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/smtp" actions={can('smtp:manage') && <Button leftSection={<IconPlus size={16} />} onClick={modal.open}>{t('create')}</Button>} />
      <CreateModal opened={opened} onClose={modal.close} />
      <Modal opened={Boolean(testing)} onClose={() => { setTesting(null); setTestResult(null); setPassword('') }} title={t('testTitle')}>
        <Stack>
          <Text size="sm" c="dimmed">{t('testHelp')}</Text>
          <PasswordInput label={t('password')} value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
          {testResult && <Alert color={testResult.ok ? 'teal' : 'red'}>{testResult.ok ? t('testOk', { host: testResult.host, port: testResult.port, ms: testResult.latencyMs }) : t('testFailed', { error: testResult.message ?? '' })}</Alert>}
          <Button loading={test.isPending} disabled={!password} onClick={() => testing && test.mutate({ id: testing.id, password })}>{t('runTest')}</Button>
        </Stack>
      </Modal>
      <SimpleGrid cols={{ base: 1, md: 2 }} mb="md">
        <Alert color="blue" icon={<IconPlugConnected size={18} />} title={t('gatewayTitle')}>
          <Text size="sm">{t('gatewayInfo', { host: query.data?.gateway.host ?? '…', port: query.data?.gateway.port ?? 587 })}</Text>
        </Alert>
        <Alert color="gray" icon={<IconKey size={18} />} title={t('kindsTitle')}>
          <Text size="sm">{t('kindsInfo')}</Text>
        </Alert>
      </SimpleGrid>
      <Card p={0}>
        <QueryState query={query} isEmpty={(d) => d.credentials.length === 0} empty={<EmptyState title={t('emptyTitle')} description={t('emptyText')} />}>
          {(res) => (
            <Table.ScrollContainer minWidth={900}>
              <Table verticalSpacing="sm">
                <Table.Thead><Table.Tr><Table.Th>{t('identity')}</Table.Th><Table.Th>{t('type')}</Table.Th><Table.Th>{t('username')}</Table.Th><Table.Th>{t('server')}</Table.Th><Table.Th>{tc('status')}</Table.Th><Table.Th>{tc('lastUsed')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {res.credentials.map((c) => (
                    <Table.Tr key={c.id}>
                      <Table.Td><Text size="sm" fw={600}>{address(c.identityId)}</Text><Text size="xs" c="dimmed">{c.name}</Text></Table.Td>
                      <Table.Td><Badge color={c.type === 'native' ? 'grape' : 'nest'}>{c.type === 'native' ? t('nativeShort') : t('gatewayShort')}</Badge></Table.Td>
                      <Table.Td><Text size="sm" className="rn-mono">{c.username}</Text></Table.Td>
                      <Table.Td><Text size="sm" className="rn-mono">{c.endpoint.host}:{c.endpoint.port}</Text><Text size="xs" c="dimmed">{(c.endpoint.security ?? '').toUpperCase()}</Text></Table.Td>
                      <Table.Td><StatusBadge status={c.status} /></Table.Td>
                      <Table.Td><Text size="xs" c="dimmed">{c.lastUsedAt ? fromNow(c.lastUsedAt) : tc('never')}</Text></Table.Td>
                      <Table.Td>
                        {c.status === 'active' && (
                          <Menu position="bottom-end" withinPortal>
                            <Menu.Target><ActionIcon variant="subtle" aria-label={tc('actions')}><IconDots size={18} /></ActionIcon></Menu.Target>
                            <Menu.Dropdown>
                              <Menu.Item leftSection={<IconPlugConnected size={14} />} onClick={() => setTesting(c)}>{t('test')}</Menu.Item>
                              {can('smtp:manage') && <Menu.Item leftSection={<IconRefresh size={14} />} onClick={() => confirmAction({ title: t('rotateTitle'), message: t('rotateText'), confirm: t('rotate'), cancel: tc('cancel'), onConfirm: () => rotate.mutate(c.id) })}>{t('rotate')}</Menu.Item>}
                              {can('smtp:manage') && <Menu.Item color="red" leftSection={<IconBan size={14} />} onClick={() => confirmAction({ title: t('revokeTitle'), message: c.type === 'native' ? t('revokeNativeText') : t('revokeText'), confirm: t('revoke'), cancel: tc('cancel'), danger: true, onConfirm: () => revoke.mutate(c.id) })}>{t('revoke')}</Menu.Item>}
                            </Menu.Dropdown>
                          </Menu>
                        )}
                      </Table.Td>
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
