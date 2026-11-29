'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button, Group, Select, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { IconAt, IconListCheck, IconMail, IconSend } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Identity } from '@/lib/types'
import { EMAIL, type QuickActionProps } from '../types'

export function SendTestEmailWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.sendTest')
  const tc = useTranslations('compose')
  const { session } = useSession()
  const initial = { from: null as string | null, to: session?.user.email ?? '', subject: t('defaultSubject'), text: t('defaultBody') }
  const w = useWizard<typeof initial, { id: string }>(initial, onClose)
  const { values: v, set } = w
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const senders = (identities.data ?? []).filter((i) => i.canSend)
  const send = useApiMutation(() => api<{ id: string }>('/messages/send', { body: { from: v.from, to: [v.to], subject: v.subject, text: v.text }, headers: { 'idempotency-key': crypto.randomUUID() } }), { invalidate: [['messages']], onSuccess: w.setResult })
  const steps: WizardStep[] = [
    {
      id: 'from',
      icon: IconAt,
      label: t('steps.from'),
      description: v.from ?? t('descriptions.from'),
      help: t('help.from'),
      done: Boolean(v.from),
      content: <Select label={tc('from')} data={senders.map((i) => i.address)} value={v.from} onChange={(a) => set('from', a)} searchable nothingFoundMessage={t('noSender')} />,
    },
    {
      id: 'message',
      icon: IconMail,
      label: t('steps.message'),
      description: v.to || t('descriptions.message'),
      help: t('help.message'),
      done: EMAIL.test(v.to) && v.subject.trim().length > 0,
      content: (
        <Stack>
          <TextInput label={tc('to')} type="email" value={v.to} onChange={(e) => set('to', e.currentTarget.value.trim())} />
          <TextInput label={tc('subject')} value={v.subject} onChange={(e) => set('subject', e.currentTarget.value)} />
          <Textarea label={tc('body')} autosize minRows={4} value={v.text} onChange={(e) => set('text', e.currentTarget.value)} />
        </Stack>
      ),
    },
    {
      id: 'review',
      icon: IconListCheck,
      label: t('steps.review'),
      description: t('descriptions.review'),
      done: false,
      content: <ReviewList onEdit={w.setActive} rows={[{ label: tc('from'), value: v.from, step: 0 }, { label: tc('to'), value: v.to || null, step: 1 }, { label: tc('subject'), value: v.subject || null, step: 1 }]} />,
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
      submitLabel={tc('send')}
      submitIcon={IconSend}
      onSubmit={() => send.mutate(undefined)}
      submitting={send.isPending}
      result={w.result && (
        <Stack>
          <Text size="sm">{tc('queued')}</Text>
          <Group><Button component={Link} href="/inbox" variant="light" onClick={w.close}>{t('openSent')}</Button></Group>
        </Stack>
      )}
    />
  )
}
