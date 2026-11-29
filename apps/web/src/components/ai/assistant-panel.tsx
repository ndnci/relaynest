'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { ActionIcon, Alert, Badge, Box, Button, Card, Code, Group, Loader, Paper, ScrollArea, Select, Stack, Text, Textarea, ThemeIcon, Tooltip, UnstyledButton } from '@mantine/core'
import {
  IconAlertTriangle, IconArrowLeft, IconCheck, IconHistory, IconMessagePlus, IconPlayerStopFilled, IconSend, IconSettings, IconSparkles, IconTool, IconTrash, IconX,
} from '@tabler/icons-react'
import { Markdown } from './markdown'
import { ProviderLogo } from '@/components/provider-logo'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api, apiStream, ApiError } from '@/lib/api'
import { fromNow } from '@/lib/format'
import type { AiModel, AiStatus } from '@/lib/types'

type ToolStatus = 'running' | 'ok' | 'error' | 'pending'
type Item =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  | { kind: 'tool'; id: string; name: string; title: string; status: ToolStatus; summary?: string; args?: Record<string, unknown> }
  | { kind: 'error'; text: string }

interface PendingCall { id: string; name: string; title: string; args: Record<string, unknown>; destructive: boolean }

type ServerEvent =
  | { type: 'conversation'; id: string; title: string; model: string }
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; id: string; name: string; title: string; args: Record<string, unknown>; needsApproval: boolean }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; summary: string }
  | { type: 'approval_required'; toolCalls: PendingCall[] }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string }

interface ConversationSummary { id: string; title: string; model: string | null; pending: boolean; updatedAt: string }
interface ConversationDetail {
  id: string
  title: string
  model: string | null
  pending: { toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> } | null
  messages: Array<{ id: string; role: 'user' | 'assistant' | 'tool'; content: string; toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> | null; toolCallId: string | null; isError: boolean }>
}

const humanize = (name: string) => name.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** Shown instead of the chat while the assistant is not ready: explains what is missing and how to fix it. */
function Guidance({ status, onClose, onSetup }: { status: AiStatus; onClose: () => void; onSetup: () => void }) {
  const t = useTranslations('assistant.guide')
  const queryClient = useQueryClient()
  const { workspace } = useSession()
  const models = useApiQuery<AiModel[]>(['ai-models', 'active'], status.state === 'no_model' && status.canManage ? '/ai/models' : null)
  const setModel = useApiMutation((model: string) => api(`/ai/providers/${status.provider!.id}`, { method: 'PATCH', body: { defaultModel: model } }), {
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [workspace?.id, 'ai-status'] }),
  })
  const settingsLink = (label: string) => (
    <Button component={Link} href="/settings?tab=assistant" variant="light" leftSection={<IconSettings size={16} />} onClick={onClose}>{label}</Button>
  )
  let body: ReactNode
  if (!status.canManage && status.state !== 'ready') {
    body = <Text size="sm">{t('askAdmin')}</Text>
  } else if (status.state === 'no_provider') {
    body = (
      <>
        <Text size="sm">{t('noProvider')}</Text>
        <Stack gap={6}>
          {(['openai', 'anthropic', 'openrouter', 'deepseek'] as const).map((k) => (
            <Group key={k} gap="xs"><ProviderLogo providerKey={k} size="xs" /><Text size="xs" c="dimmed">{t(`examples.${k}`)}</Text></Group>
          ))}
        </Stack>
        <Group><Button leftSection={<IconSparkles size={16} />} onClick={onSetup}>{t('setUp')}</Button></Group>
      </>
    )
  } else if (status.state === 'no_active') {
    body = <><Text size="sm">{t('noActive')}</Text><Group>{settingsLink(t('chooseActive'))}</Group></>
  } else if (status.state === 'check_failed') {
    body = (
      <>
        <Text size="sm">{t('checkFailed', { name: status.provider?.name ?? '' })}</Text>
        {status.provider?.statusMessage && <Code block>{status.provider.statusMessage}</Code>}
        <Group>{settingsLink(t('fixConnection'))}</Group>
      </>
    )
  } else if (status.state === 'no_model') {
    body = (
      <>
        <Text size="sm">{t('noModel')}</Text>
        <Select placeholder={t('chooseModel')} data={(models.data ?? []).map((m) => ({ value: m.id, label: m.label }))} searchable onChange={(m) => m && setModel.mutate(m)} disabled={models.isLoading} rightSection={models.isLoading ? <Loader size="xs" /> : undefined} nothingFoundMessage={t('noModels')} />
        {models.error && <Alert color="red">{(models.error as Error).message}</Alert>}
      </>
    )
  }
  return (
    <Stack p="md" gap="md">
      <Group gap="sm" wrap="nowrap">
        <ThemeIcon size={40} radius="xl" variant="light"><IconSparkles size={22} /></ThemeIcon>
        <Text fw={700}>{t('title')}</Text>
      </Group>
      {body}
    </Stack>
  )
}

function ToolCard({ item }: { item: Extract<Item, { kind: 'tool' }> }) {
  const t = useTranslations('assistant')
  const icon = item.status === 'running' ? <Loader size={14} /> : item.status === 'ok' ? <IconCheck size={14} color="var(--mantine-color-teal-6)" /> : item.status === 'pending' ? <IconAlertTriangle size={14} color="var(--mantine-color-orange-6)" /> : <IconX size={14} color="var(--mantine-color-red-6)" />
  return (
    <Group gap={8} wrap="nowrap" px="sm" py={6} style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 'var(--mantine-radius-md)' }}>
      <IconTool size={14} style={{ flexShrink: 0, opacity: 0.6 }} />
      <Text size="xs" fw={600} className="shrink-0">{item.title}</Text>
      {item.summary && <Text size="xs" c={item.status === 'error' ? 'red' : 'dimmed'} lineClamp={2}>{item.summary}</Text>}
      {item.status === 'pending' && <Text size="xs" c="dimmed">{t('awaitingApproval')}</Text>}
      <Box ml="auto" style={{ display: 'flex' }}>{icon}</Box>
    </Group>
  )
}

export function AssistantPanel({ status, onClose, onSetup }: { status: AiStatus | undefined; onClose: () => void; onSetup: () => void }) {
  const t = useTranslations('assistant')
  const tc = useTranslations('common')
  const queryClient = useQueryClient()
  const { workspace } = useSession()
  const [view, setView] = useState<'chat' | 'history'>('chat')
  const [items, setItems] = useState<Item[]>([])
  const [pending, setPending] = useState<PendingCall[] | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [model, setModel] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const ready = status?.state === 'ready'
  const models = useApiQuery<AiModel[]>(['ai-models', 'active'], ready ? '/ai/models' : null)
  const history = useApiQuery<ConversationSummary[]>(['ai-conversations'], view === 'history' ? '/ai/conversations' : null)
  const removeConversation = useApiMutation((id: string) => api(`/ai/conversations/${id}`, { method: 'DELETE' }), { invalidate: [['ai-conversations']] })
  const activeModel = model ?? status?.provider?.model ?? null

  useEffect(() => {
    viewport.current?.scrollTo({ top: viewport.current.scrollHeight })
  }, [items, pending])
  useEffect(() => () => abort.current?.abort(), [])

  const newChat = () => {
    abort.current?.abort()
    setItems([])
    setPending(null)
    setConversationId(null)
    setView('chat')
  }

  const open = async (id: string) => {
    const c = await api<ConversationDetail>(`/ai/conversations/${id}`)
    const results = new Map(c.messages.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m.isError]))
    const next: Item[] = []
    for (const m of c.messages) {
      if (m.role === 'user') next.push({ kind: 'user', text: m.content })
      if (m.role === 'assistant') {
        if (m.content) next.push({ kind: 'assistant', text: m.content })
        for (const call of m.toolCalls ?? []) {
          const done = results.has(call.id)
          next.push({ kind: 'tool', id: call.id, name: call.name, title: humanize(call.name), status: !done ? 'pending' : results.get(call.id) ? 'error' : 'ok', args: call.args })
        }
      }
    }
    setItems(next)
    setConversationId(c.id)
    setPending(c.pending ? c.pending.toolCalls.map((p) => ({ ...p, title: humanize(p.name), destructive: false })) : null)
    setView('chat')
  }

  const run = async (body: Record<string, unknown>) => {
    setBusy(true)
    const controller = new AbortController()
    abort.current = controller
    const update = (fn: (prev: Item[]) => Item[]) => setItems(fn)
    try {
      await apiStream<ServerEvent>('/ai/chat', { ...body, conversationId: conversationId ?? undefined, model: activeModel ?? undefined }, (e) => {
        if (e.type === 'conversation') setConversationId(e.id)
        else if (e.type === 'text') {
          update((prev) => {
            const last = prev.at(-1)
            return last?.kind === 'assistant' ? [...prev.slice(0, -1), { ...last, text: last.text + e.delta }] : [...prev, { kind: 'assistant', text: e.delta }]
          })
        } else if (e.type === 'tool_call') {
          update((prev) => [...prev, { kind: 'tool', id: e.id, name: e.name, title: e.title, status: e.needsApproval ? 'pending' : 'running', args: e.args }])
        } else if (e.type === 'tool_result') {
          update((prev) => {
            const exists = prev.some((i) => i.kind === 'tool' && i.id === e.id)
            if (!exists) return [...prev, { kind: 'tool', id: e.id, name: e.name, title: humanize(e.name), status: e.ok ? 'ok' : 'error', summary: e.summary }]
            return prev.map((i) => (i.kind === 'tool' && i.id === e.id ? { ...i, status: e.ok ? 'ok' : 'error', summary: e.summary } : i))
          })
        } else if (e.type === 'approval_required') setPending(e.toolCalls)
        else if (e.type === 'error') update((prev) => [...prev, { kind: 'error', text: e.message }])
      }, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) setItems((prev) => [...prev, { kind: 'error', text: error instanceof ApiError ? error.message : String(error) }])
    } finally {
      setBusy(false)
      void queryClient.invalidateQueries({ queryKey: [workspace?.id, 'ai-conversations'] })
    }
  }

  const send = (text = input) => {
    const message = text.trim()
    if (!message || busy) return
    setInput('')
    setPending(null)
    setItems((prev) => [...prev.map((i) => (i.kind === 'tool' && i.status === 'pending' ? { ...i, status: 'error' as const, summary: t('declined') } : i)), { kind: 'user', text: message }])
    void run({ message })
  }

  const decide = (approved: boolean) => {
    if (!pending) return
    const approvals = pending.map((p) => ({ toolCallId: p.id, approved }))
    setItems((prev) => prev.map((i) => (i.kind === 'tool' && i.status === 'pending' ? { ...i, status: approved ? 'running' : 'error', summary: approved ? undefined : t('declined') } : i)))
    setPending(null)
    void run({ approvals })
  }

  const header = (
    <Group justify="space-between" wrap="nowrap" px="sm" py={8} style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
      <Group gap={8} wrap="nowrap" className="min-w-0">
        {view === 'history' ? (
          <ActionIcon variant="subtle" color="gray" onClick={() => setView('chat')} aria-label={tc('back')}><IconArrowLeft size={18} /></ActionIcon>
        ) : (
          <ThemeIcon size={28} radius="xl" variant="gradient" gradient={{ from: 'nest.6', to: 'grape.5', deg: 135 }}><IconSparkles size={16} /></ThemeIcon>
        )}
        <Text fw={700} size="sm">{view === 'history' ? t('history') : t('title')}</Text>
      </Group>
      <Group gap={2} wrap="nowrap">
        {ready && view === 'chat' && (
          <Select
            size="xs"
            w={170}
            aria-label={t('model')}
            data={(models.data ?? (activeModel ? [{ id: activeModel, label: activeModel }] : [])).map((m) => ({ value: m.id, label: m.label }))}
            value={activeModel}
            onChange={(m) => m && setModel(m)}
            searchable
            allowDeselect={false}
            comboboxProps={{ withinPortal: true, zIndex: 400 }}
            nothingFoundMessage={t('noModels')}
          />
        )}
        {ready && <Tooltip label={t('history')}><ActionIcon variant="subtle" color="gray" onClick={() => setView('history')} aria-label={t('history')}><IconHistory size={18} /></ActionIcon></Tooltip>}
        {ready && <Tooltip label={t('newChat')}><ActionIcon variant="subtle" color="gray" onClick={newChat} aria-label={t('newChat')}><IconMessagePlus size={18} /></ActionIcon></Tooltip>}
        <Tooltip label={tc('close')}><ActionIcon variant="subtle" color="gray" onClick={onClose} aria-label={tc('close')}><IconX size={18} /></ActionIcon></Tooltip>
      </Group>
    </Group>
  )

  if (!status) return <Stack h="100%">{header}<Group justify="center" p="xl"><Loader /></Group></Stack>
  if (!ready) return <Stack h="100%" gap={0}>{header}<ScrollArea style={{ flex: 1 }}><Guidance status={status} onClose={onClose} onSetup={onSetup} /></ScrollArea></Stack>

  if (view === 'history') {
    return (
      <Stack h="100%" gap={0}>
        {header}
        <ScrollArea style={{ flex: 1 }} p="xs">
          {history.isLoading && <Group justify="center" p="md"><Loader size="sm" /></Group>}
          {history.data?.length === 0 && <Text size="sm" c="dimmed" ta="center" p="md">{t('noHistory')}</Text>}
          <Stack gap={4}>
            {history.data?.map((c) => (
              <Group key={c.id} wrap="nowrap" gap={4} className="rn-row-interactive" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
                <UnstyledButton onClick={() => void open(c.id)} p="xs" style={{ flex: 1, minWidth: 0 }}>
                  <Text size="sm" fw={500} truncate>{c.title}</Text>
                  <Group gap={6}><Text size="xs" c="dimmed">{fromNow(c.updatedAt)}</Text>{c.pending && <Badge size="xs" color="orange">{t('awaitingApproval')}</Badge>}</Group>
                </UnstyledButton>
                <ActionIcon variant="subtle" color="gray" mr={4} aria-label={tc('delete')} onClick={() => removeConversation.mutate(c.id)}><IconTrash size={16} /></ActionIcon>
              </Group>
            ))}
          </Stack>
        </ScrollArea>
      </Stack>
    )
  }

  return (
    <Stack h="100%" gap={0}>
      {header}
      <ScrollArea style={{ flex: 1 }} viewportRef={viewport} px="sm">
        <Stack gap="sm" py="sm">
          {items.length === 0 && (
            <Stack gap="sm" py="md">
              <Text size="sm">{t('welcome')}</Text>
              {(['setup', 'dns', 'address', 'unread'] as const).map((k) => (
                <Card key={k} component="button" type="button" padding="xs" className="rn-card-interactive" onClick={() => send(t(`suggestions.${k}`))}>
                  <Text size="sm">{t(`suggestions.${k}`)}</Text>
                </Card>
              ))}
            </Stack>
          )}
          {items.map((item, index) => {
            if (item.kind === 'user') return <Paper key={index} p="xs" px="sm" radius="lg" bg="var(--mantine-color-nest-light)" ml="xl" style={{ alignSelf: 'flex-end' }}><Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{item.text}</Text></Paper>
            if (item.kind === 'assistant') return <Box key={index} mr="md"><Markdown>{item.text}</Markdown></Box>
            if (item.kind === 'tool') return <ToolCard key={item.id} item={item} />
            return <Alert key={index} color="red" icon={<IconAlertTriangle size={16} />} p="xs"><Text size="sm">{item.text}</Text></Alert>
          })}
          {busy && items.at(-1)?.kind !== 'assistant' && <Group gap={6}><Loader size="xs" type="dots" /><Text size="xs" c="dimmed">{t('thinking')}</Text></Group>}
          {pending && (
            <Card padding="sm" style={{ borderColor: 'var(--mantine-color-orange-5)' }}>
              <Group gap={6} mb={6}><IconAlertTriangle size={16} color="var(--mantine-color-orange-6)" /><Text size="sm" fw={600}>{t('approvalTitle')}</Text></Group>
              <Text size="xs" c="dimmed" mb="xs">{t('approvalText')}</Text>
              <Stack gap={6} mb="sm">
                {pending.map((p) => (
                  <Box key={p.id}>
                    <Group gap={6}><Text size="sm" fw={600}>{p.title}</Text>{p.destructive && <Badge size="xs" color="red">{t('destructive')}</Badge>}</Group>
                    <Code block style={{ fontSize: 11, maxHeight: 140, overflow: 'auto' }}>{JSON.stringify(p.args, null, 2)}</Code>
                  </Box>
                ))}
              </Stack>
              <Group justify="flex-end" gap="xs">
                <Button size="xs" variant="default" leftSection={<IconX size={14} />} onClick={() => decide(false)}>{t('decline')}</Button>
                <Button size="xs" color={pending.some((p) => p.destructive) ? 'red' : 'nest'} leftSection={<IconCheck size={14} />} onClick={() => decide(true)}>{t('approve')}</Button>
              </Group>
            </Card>
          )}
        </Stack>
      </ScrollArea>
      <Box p="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Textarea
            style={{ flex: 1 }}
            autosize
            minRows={1}
            maxRows={6}
            placeholder={pending ? t('placeholderPending') : t('placeholder')}
            value={input}
            onChange={(e) => setInput(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            aria-label={t('placeholder')}
            data-autofocus
          />
          {busy ? (
            <Tooltip label={t('stop')}><ActionIcon size={36} variant="light" color="red" onClick={() => abort.current?.abort()} aria-label={t('stop')}><IconPlayerStopFilled size={16} /></ActionIcon></Tooltip>
          ) : (
            <Tooltip label={t('send')}><ActionIcon size={36} onClick={() => send()} disabled={!input.trim()} aria-label={t('send')}><IconSend size={16} /></ActionIcon></Tooltip>
          )}
        </Group>
        <Text size="10px" c="dimmed" mt={4}>{t('disclaimer')}</Text>
      </Box>
    </Stack>
  )
}
