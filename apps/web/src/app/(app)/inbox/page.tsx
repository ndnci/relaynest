'use client'
import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks'
import { Badge, Button, Card, Drawer, Grid, Group, Pagination, SegmentedControl, Stack, Switch, Text, TextInput, UnstyledButton, Center, Loader } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconPaperclip, IconPencil, IconSearch } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { MailboxSelect } from '@/components/mailbox-select'
import { IdentitySelect } from '@/components/identity-select'
import { StatusBadge } from '@/components/status-badge'
import { ComposeModal, type ComposeMode } from '@/components/inbox/compose'
import { MessageView } from '@/components/inbox/message-view'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { MessageSummary, Paginated } from '@/lib/types'
import { fromNow } from '@/lib/format'

function Inbox() {
  const t = useTranslations('inbox')
  const params = useSearchParams()
  const router = useRouter()
  const { can } = useSession()
  const isMobile = useMediaQuery('(max-width: 62em)')
  const [mailboxId, setMailboxId] = useState<string | null>(params.get('mailboxId'))
  const [identityId, setIdentityId] = useState<string | null>(null)
  const [direction, setDirection] = useState(params.get('direction') ?? 'inbound')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [debouncedSearch] = useDebouncedValue(search, 350)
  const [debouncedFrom] = useDebouncedValue(from, 350)
  const [unread, setUnread] = useState(false)
  const [archived, setArchived] = useState(false)
  const [range, setRange] = useState<[string | null, string | null]>([null, null])
  // The page resets to 1 whenever a filter changes.
  const filterKey = JSON.stringify([mailboxId, identityId, direction, debouncedSearch, debouncedFrom, unread, archived, range])
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 })
  const page = pageState.key === filterKey ? pageState.page : 1
  const setPage = (value: number) => setPageState({ key: filterKey, page: value })
  const [selected, setSelected] = useState<string | null>(params.get('message'))
  const [compose, setCompose] = useState<ComposeMode | null>(null)
  const [threadId, setThreadId] = useState<string | null>(null)

  const query = useApiQuery<Paginated<MessageSummary>>(['messages', mailboxId, identityId, direction, debouncedSearch, debouncedFrom, unread, archived, range, page], '/messages', {
    query: { mailboxId, identityId, direction: direction === 'all' ? undefined : direction, q: debouncedSearch, from: debouncedFrom, unread: unread || undefined, archived, dateFrom: range[0] ?? undefined, dateTo: range[1] ? `${range[1]}T23:59:59Z` : undefined, page, perPage: 30 },
    refetchInterval: 20_000,
  })
  const thread = useApiQuery<{ id: string; subject: string; messages: MessageSummary[] }>(['thread', threadId], threadId ? `/threads/${threadId}` : null)
  const markRead = useApiMutation((id: string) => api(`/messages/${id}`, { method: 'PATCH', body: { isRead: true } }), { invalidate: [['messages']], silentError: true })

  const open = (m: MessageSummary) => {
    setSelected(m.id)
    if (!m.isRead) markRead.mutate(m.id)
    router.replace(`/inbox?${new URLSearchParams({ ...(mailboxId ? { mailboxId } : {}), message: m.id })}`, { scroll: false })
  }

  const list = (
    <Card p={0}>
      <QueryState query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title={t('emptyTitle')} description={t('emptyText')} />}>
        {(res) => (
          <Stack gap={0}>
            {res.data.map((m) => (
              <UnstyledButton key={m.id} onClick={() => open(m)} p="sm" className="rn-row-interactive" data-selected={selected === m.id || undefined} style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
                <Group justify="space-between" wrap="nowrap" gap="xs">
                  <Text size="sm" fw={m.isRead ? 400 : 700} truncate>{m.direction === 'outbound' ? t('toPrefix', { to: m.to?.join(', ') ?? '' }) : m.fromName || m.fromAddress}</Text>
                  <Text size="xs" c="dimmed" className="shrink-0">{fromNow(m.receivedAt ?? m.sentAt ?? m.createdAt)}</Text>
                </Group>
                <Group gap={6} wrap="nowrap">
                  {!m.isRead && <Badge size="xs" circle color="nest"> </Badge>}
                  <Text size="sm" fw={m.isRead ? 400 : 600} truncate>{m.subject || t('noSubject')}</Text>
                  {m.hasAttachments && <IconPaperclip size={14} style={{ flexShrink: 0 }} />}
                </Group>
                <Group justify="space-between" wrap="nowrap" gap="xs">
                  <Text size="xs" c="dimmed" lineClamp={1}>{m.snippet}</Text>
                  {m.direction === 'outbound' && <StatusBadge status={m.status} />}
                </Group>
              </UnstyledButton>
            ))}
            {res.meta.lastPage > 1 && <Group justify="center" p="sm"><Pagination size="sm" total={res.meta.lastPage} value={page} onChange={setPage} /></Group>}
            <Text size="xs" c="dimmed" ta="center" pb="xs">{t('total', { count: res.meta.total })}</Text>
          </Stack>
        )}
      </QueryState>
    </Card>
  )

  const detail = selected ? (
    <Card><MessageView id={selected} onCompose={setCompose} onThread={setThreadId} onClosed={() => setSelected(null)} /></Card>
  ) : (
    <Card><EmptyState title={t('selectTitle')} description={t('selectText')} /></Card>
  )

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/inbox" actions={can('messages:send') && <Button leftSection={<IconPencil size={16} />} onClick={() => setCompose({ kind: 'new' })}>{t('compose')}</Button>} />
      <ComposeModal mode={compose} onClose={() => setCompose(null)} />
      <Drawer opened={Boolean(threadId)} onClose={() => setThreadId(null)} title={thread.data?.subject ?? t('thread')} position="right" size="lg">
        <Stack gap="xs">{(thread.data?.messages ?? []).map((m) => (
          <UnstyledButton key={m.id} onClick={() => { setThreadId(null); setSelected(m.id) }}>
            <Card p="sm" className="rn-card-interactive"><Group justify="space-between"><Text size="sm" fw={600}>{m.fromName || m.fromAddress}</Text><Text size="xs" c="dimmed">{fromNow(m.receivedAt ?? m.sentAt ?? m.createdAt)}</Text></Group><Text size="xs" c="dimmed" lineClamp={2}>{m.snippet}</Text></Card>
          </UnstyledButton>
        ))}</Stack>
      </Drawer>
      <Card mb="md" p="sm">
        <Group gap="sm" align="flex-end">
          <SegmentedControl value={direction} onChange={setDirection} data={[{ value: 'inbound', label: t('received') }, { value: 'outbound', label: t('sent') }, { value: 'all', label: t('all') }]} />
          <TextInput leftSection={<IconSearch size={16} />} placeholder={t('searchPlaceholder')} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={240} aria-label={t('search')} />
          <TextInput placeholder={t('fromFilter')} value={from} onChange={(e) => setFrom(e.currentTarget.value)} w={180} aria-label={t('fromFilter')} />
          <MailboxSelect placeholder={t('allMailboxes')} value={mailboxId} onChange={setMailboxId} w={180} aria-label={t('mailbox')} />
          <IdentitySelect placeholder={t('allIdentities')} value={identityId} onChange={setIdentityId} w={200} aria-label={t('identity')} />
          <DatePickerInput type="range" placeholder={t('dateRange')} value={range} onChange={(v) => setRange(v as [string | null, string | null])} clearable w={220} aria-label={t('dateRange')} />
          <Switch label={t('unreadOnly')} checked={unread} onChange={(e) => setUnread(e.currentTarget.checked)} />
          <Switch label={t('archived')} checked={archived} onChange={(e) => setArchived(e.currentTarget.checked)} />
        </Group>
      </Card>
      {isMobile ? (
        <>
          {list}
          <Drawer opened={Boolean(selected)} onClose={() => setSelected(null)} size="100%" position="right" title={t('message')}>{selected && <MessageView id={selected} onCompose={setCompose} onThread={setThreadId} onClosed={() => setSelected(null)} />}</Drawer>
        </>
      ) : (
        <Grid gap="md">
          <Grid.Col span={{ base: 12, lg: 5 }}>{list}</Grid.Col>
          <Grid.Col span={{ base: 12, lg: 7 }}>{detail}</Grid.Col>
        </Grid>
      )}
    </>
  )
}

export default function InboxPage() {
  return (
    <Suspense fallback={<Center py="xl"><Loader size="sm" /></Center>}>
      <Inbox />
    </Suspense>
  )
}
