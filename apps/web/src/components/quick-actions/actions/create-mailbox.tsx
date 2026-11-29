'use client'
import { useTranslations } from 'next-intl'
import { Alert, Group, Radio, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { IconCloudUpload, IconDatabase, IconId, IconListCheck } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { ProviderSelect } from '@/components/provider-select'
import { useApiMutation } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Mailbox } from '@/lib/types'
import type { QuickActionProps } from '../types'

const INITIAL = { name: '', description: '', backend: 'relaynest' as 'relaynest' | 'external', mailboxProviderId: null as string | null, externalAddress: '', syncFolder: 'INBOX' }

export function CreateMailboxWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createMailbox')
  const tm = useTranslations('mailboxes')
  const w = useWizard<typeof INITIAL, Mailbox>(INITIAL, onClose)
  const { values: v, set } = w
  const create = useApiMutation(
    () => api<Mailbox>('/mailboxes', { body: { ...v, description: v.description || null, externalAddress: v.externalAddress || null, mailboxProviderId: v.backend === 'external' ? v.mailboxProviderId : null } }),
    { invalidate: [['mailboxes']], onSuccess: w.setResult }
  )
  const steps: WizardStep[] = [
    {
      id: 'details',
      icon: IconId,
      label: t('steps.details'),
      description: t('descriptions.details'),
      help: t('help.details'),
      done: v.name.trim().length > 0,
      content: (
        <Stack>
          <TextInput label={tm('name')} placeholder="support" value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
          <Textarea label={tm('descriptionField')} autosize minRows={2} value={v.description} onChange={(e) => set('description', e.currentTarget.value)} />
        </Stack>
      ),
    },
    {
      id: 'storage',
      icon: IconDatabase,
      label: t('steps.storage'),
      description: tm(v.backend === 'relaynest' ? 'backendRelaynest' : 'backendExternal'),
      help: t('help.storage'),
      done: v.backend === 'relaynest' || Boolean(v.mailboxProviderId),
      content: (
        <Stack>
          <Radio.Group value={v.backend} onChange={(b) => set('backend', b as typeof v.backend)}>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              {(['relaynest', 'external'] as const).map((b) => (
                <Radio.Card key={b} value={b} p="sm" radius="md" className="rn-card-interactive" data-selected={v.backend === b || undefined}>
                  <Group wrap="nowrap" align="flex-start" gap="sm">
                    <Radio.Indicator />
                    <Stack gap={2}>
                      <Text size="sm" fw={600}>{tm(b === 'relaynest' ? 'backendRelaynest' : 'backendExternal')}</Text>
                      <Text size="xs" c="dimmed">{tm(b === 'relaynest' ? 'relaynestInfo' : 'externalInfo')}</Text>
                    </Stack>
                  </Group>
                </Radio.Card>
              ))}
            </SimpleGrid>
          </Radio.Group>
          {v.backend === 'external' && (
            <>
              <ProviderSelect kind="mailbox" label={tm('mailboxProvider')} value={v.mailboxProviderId} onChange={(id) => set('mailboxProviderId', id)} />
              <TextInput label={tm('externalAddress')} description={tm('externalAddressHint')} type="email" value={v.externalAddress} onChange={(e) => set('externalAddress', e.currentTarget.value)} />
              <TextInput label={tm('syncFolder')} description={tm('syncFolderHint')} value={v.syncFolder} onChange={(e) => set('syncFolder', e.currentTarget.value)} />
            </>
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
        <ReviewList
          onEdit={w.setActive}
          rows={[
            { label: tm('name'), value: v.name || null, step: 0 },
            { label: tm('descriptionField'), value: v.description || null, step: 0 },
            { label: t('steps.storage'), value: tm(v.backend === 'relaynest' ? 'backendRelaynest' : 'backendExternal'), step: 1 },
            ...(v.backend === 'external' ? [{ label: tm('externalAddress'), value: v.externalAddress || null, step: 1 }] : []),
          ]}
        />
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
      onSubmit={() => create.mutate(undefined)}
      submitting={create.isPending}
      result={w.result && (
        <Stack>
          <Text size="sm">{t('created', { name: w.result.name })}</Text>
          {w.result.backend === 'external' && w.result.provider?.capabilities?.provisionMailboxes && <Alert color="nest" icon={<IconCloudUpload size={18} />}>{t('provisionHint')}</Alert>}
        </Stack>
      )}
    />
  )
}
