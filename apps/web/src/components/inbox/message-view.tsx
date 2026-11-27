'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ActionIcon, Alert, Anchor, Badge, Button, Card, Code, Divider, Group, Menu, ScrollArea, SegmentedControl, Stack, Table, Text, Title, Tooltip, useComputedColorScheme } from '@mantine/core'
import { IconArchive, IconArrowBackUp, IconArrowForwardUp, IconDots, IconDownload, IconMail, IconMailOpened, IconPaperclip, IconPhotoOff, IconTrash, IconMessages } from '@tabler/icons-react'
import { StatusBadge } from '@/components/status-badge'
import { QueryState } from '@/components/query-state'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api, downloadUrl } from '@/lib/api'
import type { MessageDetail } from '@/lib/types'
import { formatBytes, formatDate } from '@/lib/format'
import { MailBody } from './mail-body'
import type { ComposeMode } from './compose'

export function MessageView({ id, onCompose, onThread, onClosed }: { id: string; onCompose: (m: ComposeMode) => void; onThread: (threadId: string) => void; onClosed: () => void }) {
  const t = useTranslations('inbox')
  const tc = useTranslations('common')
  const [remote, setRemote] = useState(false)
  const [view, setView] = useState<'html' | 'text'>('html')
  const scheme = useComputedColorScheme('light')
  const query = useApiQuery<MessageDetail>(['messages', id, remote], `/messages/${id}${remote ? '?remoteImages=1' : ''}`)
  const update = useApiMutation((body: Record<string, boolean>) => api(`/messages/${id}`, { method: 'PATCH', body }), { invalidate: [['messages']] })
  const remove = useApiMutation(() => api(`/messages/${id}`, { method: 'DELETE' }), { invalidate: [['messages']], success: tc('deleted'), onSuccess: onClosed })
  return (
    <QueryState query={query}>
      {(m) => (
        <Stack gap="md">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Stack gap={4} className="min-w-0">
              <Title order={3} className="break-words">{m.subject || t('noSubject')}</Title>
              <Group gap={6}>
                <Badge color={m.direction === 'inbound' ? 'teal' : 'nest'}>{t(m.direction)}</Badge>
                <StatusBadge status={m.status} />
                {m.verdicts.spam && m.verdicts.spam !== 'PASS' && m.verdicts.spam !== 'UNKNOWN' && <Badge color="red">{t('spamVerdict', { verdict: m.verdicts.spam })}</Badge>}
                {m.parseTruncated && <Badge color="orange">{t('truncated')}</Badge>}
              </Group>
            </Stack>
            <Group gap={4} wrap="nowrap">
              <Tooltip label={t('reply')}><ActionIcon variant="default" size="lg" aria-label={t('reply')} onClick={() => onCompose({ kind: 'reply', message: m, all: false })}><IconArrowBackUp size={18} /></ActionIcon></Tooltip>
              <Tooltip label={t('forward')}><ActionIcon variant="default" size="lg" aria-label={t('forward')} onClick={() => onCompose({ kind: 'forward', message: m })}><IconArrowForwardUp size={18} /></ActionIcon></Tooltip>
              <Tooltip label={m.isArchived ? t('unarchive') : t('archive')}><ActionIcon variant="default" size="lg" aria-label={t('archive')} onClick={() => update.mutate({ isArchived: !m.isArchived })}><IconArchive size={18} /></ActionIcon></Tooltip>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target><ActionIcon variant="default" size="lg" aria-label={tc('actions')}><IconDots size={18} /></ActionIcon></Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => onCompose({ kind: 'reply', message: m, all: true })}>{t('replyAll')}</Menu.Item>
                  <Menu.Item leftSection={m.isRead ? <IconMail size={14} /> : <IconMailOpened size={14} />} onClick={() => update.mutate({ isRead: !m.isRead })}>{m.isRead ? t('markUnread') : t('markRead')}</Menu.Item>
                  {m.threadId && <Menu.Item leftSection={<IconMessages size={14} />} onClick={() => onThread(m.threadId!)}>{t('viewThread')}</Menu.Item>}
                  {m.hasRaw && <Menu.Item component="a" href={downloadUrl(`/messages/${m.id}/raw`)} leftSection={<IconDownload size={14} />}>{t('downloadRaw')}</Menu.Item>}
                  <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={() => confirmAction({ title: t('deleteTitle'), message: t('deleteText'), confirm: tc('delete'), cancel: tc('cancel'), danger: true, onConfirm: () => remove.mutate(undefined) })}>{tc('delete')}</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
          <Card p="sm">
            <Table withRowBorders={false} verticalSpacing={2}>
              <Table.Tbody>
                <Table.Tr><Table.Td w={90}><Text size="sm" c="dimmed">{t('from')}</Text></Table.Td><Table.Td><Text size="sm">{m.fromName ? `${m.fromName} <${m.fromAddress}>` : m.fromAddress}</Text></Table.Td></Table.Tr>
                {(['to', 'cc', 'bcc'] as const).map((kind) => {
                  const list = m.recipients.filter((r) => r.kind === kind)
                  return list.length ? <Table.Tr key={kind}><Table.Td><Text size="sm" c="dimmed">{t(kind)}</Text></Table.Td><Table.Td><Group gap={6}>{list.map((r) => <Group key={r.address} gap={4}><Text size="sm">{r.address}</Text>{m.direction === 'outbound' && r.deliveryStatus && <Tooltip label={r.deliveryDetail ?? r.deliveryStatus} disabled={!r.deliveryDetail}><span><StatusBadge status={r.deliveryStatus} /></span></Tooltip>}</Group>)}</Group></Table.Td></Table.Tr> : null
                })}
                <Table.Tr><Table.Td><Text size="sm" c="dimmed">{t('date')}</Text></Table.Td><Table.Td><Text size="sm">{formatDate(m.receivedAt ?? m.sentAt ?? m.createdAt)}</Text></Table.Td></Table.Tr>
                {m.scheduledAt && m.status === 'scheduled' && <Table.Tr><Table.Td><Text size="sm" c="dimmed">{t('scheduledFor')}</Text></Table.Td><Table.Td><Text size="sm">{formatDate(m.scheduledAt)}</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </Card>
          {m.error && <Alert color="red" title={t('deliveryError')}><Text size="sm">{m.error.message}</Text><Text size="xs" c="dimmed">{t('retries', { count: m.retryCount })}</Text></Alert>}
          {m.status === 'sent' && <Text size="xs" c="dimmed">{t('sentNotDelivered')}</Text>}
          {m.attachments.filter((a) => !a.inline).length > 0 && (
            <Group gap="xs">
              {m.attachments.filter((a) => !a.inline).map((a) => (
                <Button key={a.id} component="a" href={downloadUrl(`/attachments/${a.id}/download`)} variant="light" size="xs" leftSection={<IconPaperclip size={14} />}>
                  {a.filename} · {formatBytes(a.sizeBytes)}
                </Button>
              ))}
            </Group>
          )}
          <Divider />
          <Group justify="space-between">
            {m.html ? <SegmentedControl size="xs" value={view} onChange={(v) => setView(v as 'html' | 'text')} data={[{ value: 'html', label: 'HTML' }, { value: 'text', label: t('textOnly') }]} /> : <span />}
            {m.html && view === 'html' && m.blockedRemoteResources > 0 && !remote && (
              <Group gap={6}><IconPhotoOff size={16} /><Text size="xs" c="dimmed">{t('remoteBlocked', { count: m.blockedRemoteResources })}</Text><Anchor size="xs" onClick={() => setRemote(true)}>{t('loadRemote')}</Anchor></Group>
            )}
          </Group>
          {m.html && view === 'html' ? <MailBody html={m.html} allowRemote={remote} dark={scheme === 'dark'} /> : <ScrollArea.Autosize mah={800}><Code block style={{ whiteSpace: 'pre-wrap', background: 'transparent', fontFamily: 'inherit', fontSize: 14 }}>{m.textBody ?? t('noText')}</Code></ScrollArea.Autosize>}
        </Stack>
      )}
    </QueryState>
  )
}
