'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Alert, Anchor, Badge, Button, Card, Group, Modal, PasswordInput, Select, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { IconCheck, IconKey, IconPlugConnected, IconPlus, IconSparkles, IconTrash } from '@tabler/icons-react'
import { AiSetupWizard } from './ai-setup-wizard'
import { ProviderLogo } from '@/components/provider-logo'
import { StatusBadge } from '@/components/status-badge'
import { EmptyState, QueryState } from '@/components/query-state'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import { docsUrl } from '@/lib/docs'
import { fromNow } from '@/lib/format'
import type { AiConnection, AiModel } from '@/lib/types'

function ModelPicker({ connection }: { connection: AiConnection }) {
  const t = useTranslations('assistant.settings')
  const tc = useTranslations('common')
  const [load, setLoad] = useState(false)
  const models = useApiQuery<AiModel[]>(['ai-models', connection.id], load ? `/ai/providers/${connection.id}/models` : null)
  const update = useApiMutation((model: string) => api(`/ai/providers/${connection.id}`, { method: 'PATCH', body: { defaultModel: model } }), { invalidate: [['ai-providers'], ['ai-status'], ['ai-models']], success: tc('saved') })
  const data = models.data?.map((m) => ({ value: m.id, label: m.label === m.id ? m.id : `${m.label} (${m.id})` })) ?? (connection.defaultModel ? [{ value: connection.defaultModel, label: connection.defaultModel }] : [])
  return (
    <Select
      label={t('defaultModel')}
      placeholder={t('chooseModel')}
      data={data}
      value={connection.defaultModel}
      onDropdownOpen={() => setLoad(true)}
      onChange={(m) => m && update.mutate(m)}
      searchable
      allowDeselect={false}
      nothingFoundMessage={models.isLoading ? tc('loading') : t('noModels')}
      error={models.error ? (models.error as Error).message : undefined}
      maxDropdownHeight={280}
    />
  )
}

/** Settings tab: AI model providers for the in-app assistant. */
export function AssistantSettings() {
  const t = useTranslations('assistant.settings')
  const tc = useTranslations('common')
  const { can } = useSession()
  const manage = can('settings:manage')
  const [adding, setAdding] = useState(false)
  const [rekey, setRekey] = useState<AiConnection | null>(null)
  const [apiKey, setApiKey] = useState('')
  const query = useApiQuery<AiConnection[]>(['ai-providers'], manage ? '/ai/providers' : null)
  const invalidate = [['ai-providers'], ['ai-status'], ['ai-models']]
  const test = useApiMutation((id: string) => api<{ ok: boolean; message?: string }>(`/ai/providers/${id}/test`, { method: 'POST' }), { invalidate })
  const activate = useApiMutation((id: string) => api(`/ai/providers/${id}/activate`, { method: 'POST' }), { invalidate, success: t('activated') })
  const remove = useApiMutation((id: string) => api(`/ai/providers/${id}`, { method: 'DELETE' }), { invalidate, success: tc('deleted') })
  const saveKey = useApiMutation(() => api(`/ai/providers/${rekey!.id}`, { method: 'PATCH', body: { apiKey } }), { invalidate, success: tc('saved'), onSuccess: () => { setRekey(null); setApiKey('') } })

  if (!manage) return <Alert>{t('noPermission')}</Alert>
  return (
    <Stack>
      <AiSetupWizard opened={adding} onClose={() => setAdding(false)} />
      <Modal opened={Boolean(rekey)} onClose={() => setRekey(null)} title={t('replaceKey')}>
        <Stack>
          <PasswordInput label={t('newKey')} value={apiKey} onChange={(e) => setApiKey(e.currentTarget.value)} autoComplete="off" data-autofocus />
          <Group justify="flex-end"><Button variant="default" onClick={() => setRekey(null)}>{tc('cancel')}</Button><Button disabled={!apiKey} loading={saveKey.isPending} onClick={() => saveKey.mutate(undefined)}>{tc('save')}</Button></Group>
        </Stack>
      </Modal>
      <Group justify="space-between" align="flex-start">
        <Stack gap={2} maw={720}>
          <Title order={4}>{t('title')}</Title>
          <Text size="sm" c="dimmed">{t('description')} <Anchor href={docsUrl('guide/ai-assistant')} target="_blank" rel="noreferrer" size="sm">{tc('docs')}</Anchor></Text>
        </Stack>
        <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>{t('add')}</Button>
      </Group>
      <QueryState
        query={query}
        isEmpty={(rows) => rows.length === 0}
        empty={
          <Card>
            <EmptyState icon={<IconSparkles size={24} />} title={t('emptyTitle')} description={t('emptyText')} />
            <Group justify="center" mt="md"><Button leftSection={<IconSparkles size={16} />} onClick={() => setAdding(true)}>{t('setUp')}</Button></Group>
          </Card>
        }
      >
        {(rows) => (
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            {rows.map((c) => (
              <Card key={c.id} style={c.isActive ? { borderColor: 'var(--mantine-color-nest-5)' } : undefined}>
                <Stack gap="sm">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap" className="min-w-0">
                      <ProviderLogo providerKey={c.providerKey} label={c.providerName} />
                      <Stack gap={0} className="min-w-0">
                        <Text fw={600} truncate>{c.name}</Text>
                        <Text size="xs" c="dimmed">{c.providerName}{c.baseUrl ? ` · ${c.baseUrl}` : ''}</Text>
                      </Stack>
                    </Group>
                    <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
                      {c.isActive && <Badge color="nest" leftSection={<IconCheck size={12} />}>{t('active')}</Badge>}
                      <StatusBadge status={c.status} />
                    </Group>
                  </Group>
                  {c.status === 'failing' && c.statusMessage && <Alert color="red" p="xs"><Text size="xs">{c.statusMessage}</Text></Alert>}
                  <ModelPicker connection={c} />
                  <Text size="xs" c="dimmed">{t('checked', { when: fromNow(c.lastCheckedAt) })}</Text>
                  <Group gap="xs">
                    <Button size="xs" variant="light" leftSection={<IconPlugConnected size={14} />} loading={test.isPending && test.variables === c.id} onClick={() => test.mutate(c.id)}>{tc('test')}</Button>
                    {!c.isActive && <Button size="xs" variant="light" color="teal" leftSection={<IconCheck size={14} />} loading={activate.isPending && activate.variables === c.id} onClick={() => activate.mutate(c.id)}>{t('activate')}</Button>}
                    <Button size="xs" variant="default" leftSection={<IconKey size={14} />} onClick={() => setRekey(c)}>{t('replaceKey')}</Button>
                    <Button size="xs" variant="subtle" color="red" leftSection={<IconTrash size={14} />} onClick={() => confirmAction({ title: t('deleteTitle'), message: t('deleteText', { name: c.name }), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate(c.id) })}>{tc('delete')}</Button>
                  </Group>
                </Stack>
              </Card>
            ))}
          </SimpleGrid>
        )}
      </QueryState>
      <Alert color="gray" icon={<IconSparkles size={18} />} title={t('privacyTitle')}>{t('privacyText')}</Alert>
    </Stack>
  )
}
