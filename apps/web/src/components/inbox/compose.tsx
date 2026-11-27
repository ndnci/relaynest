'use client'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { Button, FileInput, Group, Modal, SegmentedControl, Select, Stack, TagsInput, Text, TextInput, Textarea } from '@mantine/core'
import { DateTimePicker } from '@mantine/dates'
import { IconPaperclip, IconSend } from '@tabler/icons-react'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Identity, MessageDetail } from '@/lib/types'

export type ComposeMode = { kind: 'new' } | { kind: 'reply'; message: MessageDetail; all: boolean } | { kind: 'forward'; message: MessageDetail }

async function toBase64(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < buf.length; i += 0x8000) binary += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(binary)
}

export function ComposeModal({ mode, onClose }: { mode: ComposeMode | null; onClose: () => void }) {
  const t = useTranslations('compose')
  const tc = useTranslations('common')
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const senders = (identities.data ?? []).filter((i) => i.canSend).flatMap((i) => [i.address, ...(i.aliases ?? []).filter((a) => a.enabled).map((a) => a.address)])
  const original = mode && mode.kind !== 'new' ? mode.message : null
  const defaultFrom = original?.identityId ? identities.data?.find((i) => i.id === original.identityId)?.address ?? null : null
  const form = useForm({
    mode: 'controlled',
    initialValues: { from: '' as string | null, to: [] as string[], cc: [] as string[], bcc: [] as string[], subject: '', format: 'text', text: '', html: '', files: [] as File[], scheduledAt: null as string | null },
  })
  const send = useApiMutation(
    async (v: typeof form.values) => {
      const attachments = await Promise.all(v.files.map(async (f) => ({ filename: f.name, contentType: f.type || 'application/octet-stream', contentBase64: await toBase64(f) })))
      const body = v.format === 'html' ? { html: v.html, text: undefined } : { text: v.text }
      const from = v.from ?? defaultFrom ?? undefined
      if (mode?.kind === 'reply') return api(`/messages/${mode.message.id}/reply`, { body: { from, ...body, replyAll: mode.all, attachments } })
      if (mode?.kind === 'forward') return api(`/messages/${mode.message.id}/forward`, { body: { from, to: v.to, text: v.text } })
      return api('/messages/send', { body: { from, to: v.to, cc: v.cc, bcc: v.bcc, subject: v.subject, ...body, attachments, scheduledAt: v.scheduledAt ? new Date(v.scheduledAt).toISOString() : undefined }, headers: { 'idempotency-key': crypto.randomUUID() } })
    },
    { invalidate: [['messages']], success: t('queued'), onSuccess: () => { form.reset(); onClose() } }
  )
  const title = mode?.kind === 'reply' ? t('replyTitle', { subject: mode.message.subject }) : mode?.kind === 'forward' ? t('forwardTitle', { subject: mode.message.subject }) : t('newTitle')
  return (
    <Modal opened={Boolean(mode)} onClose={onClose} title={title} size="xl">
      <form onSubmit={form.onSubmit((v) => send.mutate(v))}>
        <Stack>
          <Select label={t('from')} data={[...new Set(senders)]} searchable required={mode?.kind === 'new'} placeholder={defaultFrom ?? undefined} {...form.getInputProps('from')} />
          {mode?.kind !== 'reply' && <TagsInput label={t('to')} required placeholder={t('addressPlaceholder')} {...form.getInputProps('to')} />}
          {mode?.kind === 'new' && (
            <>
              <Group grow>
                <TagsInput label={t('cc')} {...form.getInputProps('cc')} />
                <TagsInput label={t('bcc')} {...form.getInputProps('bcc')} />
              </Group>
              <TextInput label={t('subject')} required {...form.getInputProps('subject')} />
            </>
          )}
          {mode?.kind !== 'forward' && <SegmentedControl w={220} data={[{ value: 'text', label: t('plainText') }, { value: 'html', label: 'HTML' }]} {...form.getInputProps('format')} />}
          {form.values.format === 'html' && mode?.kind !== 'forward' ? (
            <Textarea label={t('htmlBody')} autosize minRows={8} className="rn-mono" {...form.getInputProps('html')} />
          ) : (
            <Textarea label={mode?.kind === 'forward' ? t('forwardNote') : t('body')} autosize minRows={8} {...form.getInputProps('text')} />
          )}
          {mode?.kind !== 'forward' && <FileInput multiple clearable label={t('attachments')} leftSection={<IconPaperclip size={16} />} placeholder={t('attachPlaceholder')} {...form.getInputProps('files')} />}
          {mode?.kind === 'new' && <DateTimePicker label={t('schedule')} description={t('scheduleHint')} clearable minDate={new Date()} {...form.getInputProps('scheduledAt')} />}
          <Text size="xs" c="dimmed">{t('asyncNote')}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>{tc('cancel')}</Button>
            <Button type="submit" leftSection={<IconSend size={16} />} loading={send.isPending}>{form.values.scheduledAt ? t('schedule') : t('send')}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
