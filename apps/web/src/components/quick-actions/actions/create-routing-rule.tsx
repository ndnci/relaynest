'use client'
import { useTranslations } from 'next-intl'
import { Code, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { IconFilter, IconInbox, IconListCheck } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { MailboxSelect } from '@/components/mailbox-select'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Domain, Mailbox, RoutingRule } from '@/lib/types'
import type { QuickActionProps } from '../types'

const MATCH_TYPES = ['exact', 'local_part_prefix', 'regex'] as const
const INITIAL = { domainId: null as string | null, matchType: 'local_part_prefix' as (typeof MATCH_TYPES)[number], pattern: '', mailboxId: null as string | null, priority: 100 as number | string }

export function CreateRoutingRuleWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createRule')
  const ti = useTranslations('identities')
  const w = useWizard<typeof INITIAL, RoutingRule>(INITIAL, onClose)
  const { values: v, set } = w
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const mailboxes = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const create = useApiMutation(() => api<RoutingRule>('/routing-rules', { body: { ...v, priority: Number(v.priority) } }), { invalidate: [['rules']], onSuccess: w.setResult })

  const steps: WizardStep[] = [
    {
      id: 'match',
      icon: IconFilter,
      label: t('steps.match'),
      description: t('descriptions.match'),
      help: t('help.match'),
      done: v.pattern.trim().length > 0,
      content: (
        <Stack>
          <Select label={ti('ruleDomain')} description={t('domainHint')} clearable data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))} value={v.domainId} onChange={(id) => set('domainId', id)} />
          <Select label={ti('matchType')} allowDeselect={false} data={MATCH_TYPES.map((m) => ({ value: m, label: ti(`matchTypes.${m}`) }))} value={v.matchType} onChange={(m) => m && set('matchType', m as typeof v.matchType)} />
          <TextInput label={ti('pattern')} value={v.pattern} onChange={(e) => set('pattern', e.currentTarget.value)} />
          <Text size="xs" c="dimmed">{t(`examples.${v.matchType}`)} <Code>{t(`examplePatterns.${v.matchType}`)}</Code></Text>
        </Stack>
      ),
    },
    {
      id: 'target',
      icon: IconInbox,
      label: t('steps.target'),
      description: t('descriptions.target'),
      help: t('help.target'),
      done: Boolean(v.mailboxId),
      content: (
        <Stack>
          <MailboxSelect label={ti('mailbox')} value={v.mailboxId} onChange={(id) => set('mailboxId', id)} />
          <NumberInput label={ti('priority')} description={ti('priorityHint')} min={0} max={10000} value={v.priority} onChange={(n) => set('priority', n)} />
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
            { label: ti('ruleDomain'), value: domains.data?.find((d) => d.id === v.domainId)?.name ?? t('allDomains'), step: 0 },
            { label: ti('matchType'), value: ti(`matchTypes.${v.matchType}`), step: 0 },
            { label: ti('pattern'), value: v.pattern || null, step: 0 },
            { label: ti('mailbox'), value: mailboxes.data?.find((m) => m.id === v.mailboxId)?.name ?? null, step: 1 },
            { label: ti('priority'), value: String(v.priority), step: 1 },
          ]}
        />
      ),
    },
  ]

  return (
    <WizardModal opened={opened} onClose={w.close} title={t('title')} steps={steps} active={w.active} onActiveChange={w.setActive} submitLabel={t('submit')} onSubmit={() => create.mutate(undefined)} submitting={create.isPending} result={w.result && <Text size="sm">{t('created')}</Text>} />
  )
}
