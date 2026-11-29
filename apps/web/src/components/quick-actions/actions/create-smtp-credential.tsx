'use client'
import { useTranslations } from 'next-intl'
import { Alert, NumberInput, Radio, Stack, Text, TextInput } from '@mantine/core'
import { IconAt, IconInfoCircle, IconKey, IconListCheck, IconSettings } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { IdentitySelect } from '@/components/identity-select'
import { SecretTable } from '@/components/secret-once'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Identity, SmtpCredential } from '@/lib/types'
import type { QuickActionProps } from '../types'

const INITIAL = { identityId: null as string | null, type: 'gateway' as 'gateway' | 'native', name: '', rateLimitPerHour: 500 as number | string }

export function CreateSmtpCredentialWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createSmtp')
  const ts = useTranslations('smtp')
  const w = useWizard<typeof INITIAL, { credential: SmtpCredential; password: string }>(INITIAL, onClose)
  const { values: v, set } = w
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const create = useApiMutation(
    () => api<{ credential: SmtpCredential; password: string }>('/smtp-credentials', { body: { identityId: v.identityId, type: v.type, name: v.name, rateLimitPerHour: v.type === 'gateway' ? Number(v.rateLimitPerHour) : undefined } }),
    { invalidate: [['smtp'], ['identities']], onSuccess: w.setResult }
  )
  const steps: WizardStep[] = [
    {
      id: 'identity',
      icon: IconAt,
      label: t('steps.identity'),
      description: identities.data?.find((i) => i.id === v.identityId)?.address ?? t('descriptions.identity'),
      help: t('help.identity'),
      done: Boolean(v.identityId),
      content: <IdentitySelect sendOnly label={ts('identity')} value={v.identityId} onChange={(id) => set('identityId', id)} />,
    },
    {
      id: 'type',
      icon: IconSettings,
      label: t('steps.type'),
      description: ts(v.type),
      help: t('help.type'),
      done: v.name.trim().length > 0,
      content: (
        <Stack>
          <TextInput label={ts('name')} placeholder={ts('namePlaceholder')} value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
          <Radio.Group label={ts('type')} value={v.type} onChange={(x) => set('type', x as typeof v.type)}>
            <Stack gap="sm" mt={6}>
              <Radio value="gateway" label={ts('gateway')} description={ts('gatewayHint')} />
              <Radio value="native" label={ts('native')} description={ts('nativeHint')} />
            </Stack>
          </Radio.Group>
          {v.type === 'gateway' && <NumberInput label={ts('rateLimit')} min={1} max={100000} value={v.rateLimitPerHour} onChange={(n) => set('rateLimitPerHour', n)} />}
          {v.type === 'native' && <Alert color="orange" icon={<IconInfoCircle size={18} />}>{ts('nativeWarning')}</Alert>}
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
            { label: ts('identity'), value: identities.data?.find((i) => i.id === v.identityId)?.address ?? null, step: 0 },
            { label: ts('name'), value: v.name || null, step: 1 },
            { label: ts('type'), value: ts(v.type), step: 1 },
            ...(v.type === 'gateway' ? [{ label: ts('rateLimit'), value: String(v.rateLimitPerHour), step: 1 }] : []),
          ]}
        />
      ),
    },
  ]
  const r = w.result
  return (
    <WizardModal
      opened={opened}
      onClose={w.close}
      title={t('title')}
      steps={steps}
      active={w.active}
      onActiveChange={w.setActive}
      submitLabel={t('submit')}
      submitIcon={IconKey}
      onSubmit={() => create.mutate(undefined)}
      submitting={create.isPending}
      result={r && (
        <Stack>
          <Alert color="orange" icon={<IconKey size={18} />}>{ts('passwordOnce')}</Alert>
          <SecretTable
            rows={[
              { label: ts('host'), value: r.credential.endpoint.host ?? '' },
              { label: ts('port'), value: String(r.credential.endpoint.port ?? '') },
              { label: ts('security'), value: (r.credential.endpoint.security ?? '').toUpperCase() },
              { label: ts('username'), value: r.credential.username },
              { label: ts('password'), value: r.password, secret: true },
            ]}
          />
          <Text size="xs" c="dimmed">{r.credential.type === 'gateway' ? ts('gatewayReachability') : ts('nativeNote')}</Text>
        </Stack>
      )}
    />
  )
}
