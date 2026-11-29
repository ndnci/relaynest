'use client'
import { useTranslations } from 'next-intl'
import { Alert, Anchor, Button, Card, Group, PasswordInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { IconBrain, IconExternalLink, IconKey, IconListCheck, IconPlug, IconRefresh, IconShieldLock, IconSparkles } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { ProviderLogo } from '@/components/provider-logo'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api, ApiError } from '@/lib/api'
import type { AiConnection, AiModel, AiProviderDefinition } from '@/lib/types'

const INITIAL = { providerKey: null as string | null, name: '', apiKey: '', baseUrl: '', models: null as AiModel[] | null, modelsKey: '', model: null as string | null }

/** Guided setup of an AI model provider for the assistant: provider, credentials, model, review. */
export function AiSetupWizard({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const t = useTranslations('assistant.setup')
  const w = useWizard<typeof INITIAL, AiConnection>(INITIAL, onClose)
  const { values: v, set, patch } = w
  const defs = useApiQuery<AiProviderDefinition[]>(['ai-provider-definitions'], opened ? '/ai/provider-definitions' : null)
  const def = defs.data?.find((d) => d.key === v.providerKey) ?? null
  const credentialsKey = `${v.providerKey}|${v.apiKey}|${v.baseUrl}`
  const credentialsReady = Boolean(def && (!def.apiKeyRequired || v.apiKey.trim()) && (!def.baseUrlRequired || v.baseUrl.trim()))
  // Models loaded for other credentials are stale and must be loaded again.
  const models = v.modelsKey === credentialsKey ? v.models : null

  const loadModels = useApiMutation(
    () => api<AiModel[]>('/ai/providers/models', { body: { providerKey: v.providerKey, apiKey: v.apiKey || null, baseUrl: v.baseUrl || null } }),
    { silentError: true, onSuccess: (list) => patch({ models: list, modelsKey: credentialsKey, model: list.some((m) => m.id === v.model) ? v.model : null }) }
  )
  const save = useApiMutation(
    async () => {
      const created = await api<AiConnection>('/ai/providers', { body: { providerKey: v.providerKey, name: v.name || def?.displayName, apiKey: v.apiKey || null, baseUrl: v.baseUrl || null, defaultModel: v.model } })
      return created.isActive ? created : api<AiConnection>(`/ai/providers/${created.id}/activate`, { method: 'POST' })
    },
    { invalidate: [['ai-providers'], ['ai-status'], ['ai-models']], onSuccess: w.setResult, silentError: true }
  )
  const modelsError = loadModels.error as ApiError | null

  const steps: WizardStep[] = [
    {
      id: 'provider',
      icon: IconPlug,
      label: t('steps.provider'),
      description: def?.displayName ?? t('descriptions.provider'),
      help: t('help.provider'),
      done: Boolean(def),
      content: (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {(defs.data ?? []).map((d) => (
            <Card key={d.key} component="button" type="button" padding="md" className="rn-card-interactive" data-selected={v.providerKey === d.key || undefined} onClick={() => patch({ providerKey: d.key, name: d.displayName, baseUrl: d.baseUrlRequired ? v.baseUrl : '', models: null, model: null })}>
              <Group wrap="nowrap" gap="sm">
                <ProviderLogo providerKey={d.key} size="md" />
                <Stack gap={0}>
                  <Text fw={600} size="sm">{d.displayName}</Text>
                  <Text size="xs" c="dimmed">{t(`providerHints.${d.key}`)}</Text>
                </Stack>
              </Group>
            </Card>
          ))}
        </SimpleGrid>
      ),
    },
    {
      id: 'credentials',
      icon: IconKey,
      label: t('steps.credentials'),
      description: t('descriptions.credentials'),
      help: t('help.credentials'),
      done: credentialsReady,
      content: !def ? (
        <Alert color="gray">{t('chooseProviderFirst')}</Alert>
      ) : (
        <Stack>
          {def.keyUrl && (
            <Alert color="nest" icon={<IconKey size={18} />}>
              <Text size="sm">{t('getKey', { provider: def.displayName })}</Text>
              <Anchor href={def.keyUrl} target="_blank" rel="noreferrer" size="sm"><Group gap={4} component="span">{def.keyUrl.replace(/^https:\/\//, '')}<IconExternalLink size={14} /></Group></Anchor>
            </Alert>
          )}
          <TextInput label={t('name')} value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
          {(def.baseUrlRequired || def.key === 'openai-compatible') && <TextInput label={t('baseUrl')} description={t('baseUrlHint')} placeholder="http://ollama:11434/v1" value={v.baseUrl} onChange={(e) => set('baseUrl', e.currentTarget.value)} />}
          <PasswordInput label={t('apiKey')} description={def.apiKeyRequired ? t('apiKeyHint') : t('apiKeyOptional')} value={v.apiKey} onChange={(e) => set('apiKey', e.currentTarget.value)} autoComplete="off" />
          <Group gap={6}><IconShieldLock size={14} /><Text size="xs" c="dimmed">{t('keyNote')}</Text></Group>
        </Stack>
      ),
    },
    {
      id: 'model',
      icon: IconBrain,
      label: t('steps.model'),
      description: v.model ?? t('descriptions.model'),
      help: t('help.model'),
      done: Boolean(models && v.model),
      error: Boolean(modelsError),
      loading: loadModels.isPending,
      content: !credentialsReady ? (
        <Alert color="gray">{t('credentialsFirst')}</Alert>
      ) : (
        <Stack>
          <Group><Button variant={models ? 'default' : 'filled'} leftSection={<IconRefresh size={16} />} loading={loadModels.isPending} onClick={() => loadModels.mutate(undefined)}>{models ? t('reloadModels') : t('loadModels')}</Button></Group>
          {modelsError && <Alert color="red" title={t('modelsFailed')}>{modelsError.message}</Alert>}
          {models && models.length === 0 && <Alert color="orange">{t('noModels')}</Alert>}
          {models && models.length > 0 && (
            <Select label={t('model')} description={t('modelCount', { count: models.length })} placeholder={t('modelPlaceholder')} data={models.map((m) => ({ value: m.id, label: m.label === m.id ? m.id : `${m.label} (${m.id})` }))} value={v.model} onChange={(m) => set('model', m)} searchable nothingFoundMessage={t('noModelMatch')} maxDropdownHeight={280} />
          )}
        </Stack>
      ),
    },
    {
      id: 'review',
      icon: IconListCheck,
      label: t('steps.review'),
      description: t('descriptions.review'),
      done: false,
      content: (
        <Stack>
          <ReviewList
            onEdit={w.setActive}
            rows={[
              { label: t('steps.provider'), value: def ? <Group gap="xs"><ProviderLogo providerKey={def.key} size="xs" />{def.displayName}</Group> : null, step: 0 },
              { label: t('name'), value: v.name || null, step: 1 },
              ...(v.baseUrl ? [{ label: t('baseUrl'), value: v.baseUrl, step: 1 }] : []),
              { label: t('apiKey'), value: v.apiKey ? t('keySet') : def?.apiKeyRequired ? null : t('keyNone'), step: 1 },
              { label: t('model'), value: v.model, step: 2 },
            ]}
          />
          <Text size="xs" c="dimmed">{t('dataNote')}</Text>
          {save.error && <Alert color="red">{(save.error as ApiError).message}</Alert>}
        </Stack>
      ),
    },
  ]

  return (
    <WizardModal
      opened={opened}
      onClose={w.close}
      title={t('title')}
      steps={steps}
      active={w.active}
      onActiveChange={w.setActive}
      submitLabel={t('submit')}
      submitIcon={IconSparkles}
      onSubmit={() => save.mutate(undefined)}
      submitting={save.isPending}
      result={w.result && (
        <Stack>
          <Text size="sm">{t('done', { name: w.result.name })}</Text>
          <Text size="sm" c="dimmed">{t('doneHint')}</Text>
          <Group><Button leftSection={<IconSparkles size={16} />} onClick={() => { w.close(); window.dispatchEvent(new CustomEvent('relaynest:open-assistant')) }}>{t('openAssistant')}</Button></Group>
        </Stack>
      )}
    />
  )
}

