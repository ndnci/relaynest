'use client'
import { useTranslations } from 'next-intl'
import { Alert, Select, Stack, TagsInput, Text, TextInput } from '@mantine/core'
import { IconAt, IconListCheck, IconRoute } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { IdentitySelect } from '@/components/identity-select'
import { MailboxSelect } from '@/components/mailbox-select'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Alias, Domain, Identity, Mailbox } from '@/lib/types'
import { EMAIL, LOCAL_PART, type QuickActionProps } from '../types'

const INITIAL = { domainId: null as string | null, localPart: '', identityId: null as string | null, mailboxId: null as string | null, forwardTo: [] as string[] }

export function CreateAliasWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createAlias')
  const ti = useTranslations('identities')
  const w = useWizard<typeof INITIAL, Alias>(INITIAL, onClose)
  const { values: v, set } = w
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const mailboxes = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const domain = domains.data?.find((d) => d.id === v.domainId)
  const address = domain && LOCAL_PART.test(v.localPart) ? `${v.localPart}@${domain.name}` : null
  const forwardValid = v.forwardTo.every((a) => EMAIL.test(a))
  const hasDestination = Boolean(v.identityId || v.mailboxId || v.forwardTo.length > 0) && forwardValid
  const create = useApiMutation(() => api<Alias>('/aliases', { body: { address, identityId: v.identityId, mailboxId: v.mailboxId, forwardTo: v.forwardTo } }), { invalidate: [['aliases'], ['identities']], onSuccess: w.setResult })

  const steps: WizardStep[] = [
    {
      id: 'address',
      icon: IconAt,
      label: t('steps.address'),
      description: t('descriptions.address'),
      help: t('help.address'),
      done: Boolean(address),
      content: (
        <Stack>
          <Select label={t('domain')} data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))} value={v.domainId} onChange={(id) => set('domainId', id)} searchable />
          <TextInput label={ti('address')} placeholder="careers" value={v.localPart} onChange={(e) => set('localPart', e.currentTarget.value.trim().toLowerCase())} rightSection={<Text size="sm" c="dimmed" pr="sm">@{domain?.name ?? '…'}</Text>} rightSectionWidth={Math.min(260, 24 + (domain?.name.length ?? 2) * 8)} />
        </Stack>
      ),
    },
    {
      id: 'destination',
      icon: IconRoute,
      label: t('steps.destination'),
      description: t('descriptions.destination'),
      help: t('help.destination'),
      done: hasDestination,
      content: (
        <Stack>
          <IdentitySelect label={ti('aliasIdentity')} description={ti('aliasIdentityHint')} value={v.identityId} onChange={(id) => set('identityId', id)} />
          <MailboxSelect label={ti('aliasMailbox')} description={ti('aliasMailboxHint')} value={v.mailboxId} onChange={(id) => set('mailboxId', id)} />
          <TagsInput label={ti('forwardTo')} description={ti('forwardToHint')} maxTags={10} value={v.forwardTo} onChange={(x) => set('forwardTo', x)} error={!forwardValid ? t('invalidForward') : undefined} />
          {!hasDestination && <Alert color="gray">{t('destinationRequired')}</Alert>}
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
            { label: ti('address'), value: address, step: 0 },
            { label: ti('aliasIdentity'), value: identities.data?.find((i) => i.id === v.identityId)?.address ?? null, step: 1 },
            { label: ti('aliasMailbox'), value: mailboxes.data?.find((m) => m.id === v.mailboxId)?.name ?? null, step: 1 },
            { label: ti('forwardTo'), value: v.forwardTo.length ? v.forwardTo.join(', ') : null, step: 1 },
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
      result={w.result && <Text size="sm">{t('created', { address: w.result.address })}</Text>}
    />
  )
}
