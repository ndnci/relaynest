'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { Alert, Badge, Button, Card, Code, Group, Modal, MultiSelect, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Table, Tabs, Text, TextInput, Title, ActionIcon } from '@mantine/core'
import { IconBan, IconPlus } from '@tabler/icons-react'
import { MCP_TOOLS, SCOPES, SCOPE_PRESETS, type ScopePreset } from '@relaynest/shared'
import { PageHeader } from '@/components/page-header'
import { EmptyState, QueryState } from '@/components/query-state'
import { CopyValue } from '@/components/copy-value'
import { confirmAction } from '@/components/confirm'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { ApiToken, AuditEntry, Identity, Mailbox, Paginated } from '@/lib/types'
import { formatDate, fromNow } from '@/lib/format'

interface SystemInfo { mcp: { configured: boolean; ok?: boolean; publicUrl: string | null; detail?: { requests?: number } }; publicUrl: string }

function configSnippets(token: string, apiUrl: string, mcpUrl: string | null) {
  const stdio = JSON.stringify({ mcpServers: { relaynest: { command: 'node', args: ['/path/to/relaynest/apps/mcp/dist/stdio.js'], env: { RELAYNEST_API_URL: apiUrl, RELAYNEST_API_TOKEN: token } } } }, null, 2)
  const docker = JSON.stringify({ mcpServers: { relaynest: { command: 'docker', args: ['run', '-i', '--rm', '-e', 'RELAYNEST_API_URL', '-e', 'RELAYNEST_API_TOKEN', 'ghcr.io/ndnci/relaynest-mcp:latest', 'node', 'dist/stdio.js'], env: { RELAYNEST_API_URL: apiUrl, RELAYNEST_API_TOKEN: token } } } }, null, 2)
  const http = JSON.stringify({ mcpServers: { relaynest: { type: 'http', url: mcpUrl ?? 'https://mcp.example.com/mcp', headers: { Authorization: `Bearer ${token}` } } } }, null, 2)
  return { stdio, docker, http }
}

export default function McpPage() {
  const t = useTranslations('mcp')
  const tc = useTranslations('common')
  const { can } = useSession()
  const admin = can('tokens:manage')
  const [opened, modal] = useDisclosure()
  const [created, setCreated] = useState<string | null>(null)
  const [snippet, setSnippet] = useState<'stdio' | 'docker' | 'http'>('stdio')
  const system = useApiQuery<SystemInfo>(['system'], '/system')
  const tokens = useApiQuery<ApiToken[]>(['tokens'], admin ? '/tokens' : null)
  const audit = useApiQuery<Paginated<AuditEntry>>(['audit', 'mcp'], can('audit:read') ? '/audit-logs' : null, { query: { action: 'mcp.', perPage: 30 } })
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const mailboxes = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const form = useForm({ initialValues: { name: '', kind: 'mcp', preset: 'agent' as ScopePreset | 'custom', scopes: [...SCOPE_PRESETS.agent] as string[], identityIds: [] as string[], mailboxIds: [] as string[], expiresInDays: 90 as number | '' } })
  const create = useApiMutation((v: typeof form.values) => api<{ token: ApiToken; value: string }>('/tokens', { body: { name: v.name, kind: v.kind, scopes: v.scopes, identityIds: v.identityIds.length ? v.identityIds : null, mailboxIds: v.mailboxIds.length ? v.mailboxIds : null, expiresInDays: v.expiresInDays || null } }), {
    invalidate: [['tokens']],
    onSuccess: (r) => { modal.close(); form.reset(); setCreated(r.value) },
  })
  const revoke = useApiMutation((id: string) => api(`/tokens/${id}/revoke`, { method: 'POST' }), { invalidate: [['tokens']], success: t('revoked') })
  const apiUrl = system.data?.publicUrl ?? (typeof window !== 'undefined' ? window.location.origin : '')
  const snippets = created ? configSnippets(created, apiUrl, system.data?.mcp.publicUrl ?? null) : null

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/mcp" actions={admin && <Button leftSection={<IconPlus size={16} />} onClick={modal.open}>{t('createToken')}</Button>} />
      <Modal opened={opened} onClose={modal.close} title={t('createToken')} size="lg">
        <form onSubmit={form.onSubmit((v) => create.mutate(v))}>
          <Stack>
            <TextInput label={tc('name')} placeholder="Hermes recruitment agent" required {...form.getInputProps('name')} />
            <SegmentedControl data={[{ value: 'mcp', label: t('kindMcp') }, { value: 'api', label: t('kindApi') }]} {...form.getInputProps('kind')} />
            <Select label={t('preset')} allowDeselect={false} data={[...Object.keys(SCOPE_PRESETS).map((p) => ({ value: p, label: t(`presets.${p}`) })), { value: 'custom', label: t('presets.custom') }]} value={form.values.preset} onChange={(v) => { form.setFieldValue('preset', v as ScopePreset); if (v && v !== 'custom') form.setFieldValue('scopes', [...SCOPE_PRESETS[v as ScopePreset]]) }} />
            <MultiSelect label={t('scopes')} data={[...SCOPES]} searchable {...form.getInputProps('scopes')} onChange={(v) => { form.setFieldValue('scopes', v); form.setFieldValue('preset', 'custom') }} />
            <MultiSelect label={t('restrictIdentities')} description={t('restrictHint')} data={(identities.data ?? []).map((i) => ({ value: i.id, label: i.address }))} searchable clearable {...form.getInputProps('identityIds')} />
            <MultiSelect label={t('restrictMailboxes')} data={(mailboxes.data ?? []).map((m) => ({ value: m.id, label: m.name }))} searchable clearable {...form.getInputProps('mailboxIds')} />
            <NumberInput label={t('expires')} description={t('expiresHint')} min={1} max={3650} {...form.getInputProps('expiresInDays')} />
            {(form.values.identityIds.length > 0 || form.values.mailboxIds.length > 0) && form.values.scopes.some((s) => s.endsWith(':write') || s.endsWith(':manage')) && <Alert color="yellow">{t('restrictedAdmin')}</Alert>}
            <Group justify="flex-end"><Button variant="default" onClick={modal.close}>{tc('cancel')}</Button><Button type="submit" loading={create.isPending}>{tc('create')}</Button></Group>
          </Stack>
        </form>
      </Modal>
      <Modal opened={Boolean(created)} onClose={() => setCreated(null)} title={t('tokenCreated')} size="xl" closeOnClickOutside={false}>
        {created && snippets && (
          <Stack>
            <Alert color="orange">{t('tokenOnce')}</Alert>
            <CopyValue value={created} />
            <SegmentedControl value={snippet} onChange={(v) => setSnippet(v as typeof snippet)} data={[{ value: 'stdio', label: t('stdio') }, { value: 'docker', label: 'Docker (STDIO)' }, { value: 'http', label: t('http') }]} />
            <Code block className="rn-mono">{snippets[snippet]}</Code>
            <CopyValue value={snippets[snippet]} label={t('copyConfig')} mono={false} />
            <Button onClick={() => setCreated(null)}>{tc('iUnderstand')}</Button>
          </Stack>
        )}
      </Modal>
      <Tabs defaultValue="tokens">
        <Tabs.List mb="md">
          <Tabs.Tab value="tokens">{t('tabTokens')}</Tabs.Tab>
          <Tabs.Tab value="tools">{t('tabTools')}</Tabs.Tab>
          <Tabs.Tab value="connect">{t('tabConnect')}</Tabs.Tab>
          <Tabs.Tab value="audit">{t('tabAudit')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="tokens">
          <SimpleGrid cols={{ base: 1, md: 3 }} mb="md">
            <Card><Text size="xs" c="dimmed">{t('serverStatus')}</Text><Group gap={6} mt={4}>{system.data?.mcp.configured ? <Badge color={system.data.mcp.ok ? 'teal' : 'red'}>{system.data.mcp.ok ? t('online') : t('offline')}</Badge> : <Badge color="gray">{t('notConfigured')}</Badge>}</Group></Card>
            <Card><Text size="xs" c="dimmed">{t('httpEndpoint')}</Text>{system.data?.mcp.publicUrl ? <CopyValue value={system.data.mcp.publicUrl} /> : <Text size="sm">—</Text>}</Card>
            <Card><Text size="xs" c="dimmed">{t('requests')}</Text><Text fw={700} fz="xl">{system.data?.mcp.detail?.requests ?? '—'}</Text></Card>
          </SimpleGrid>
          <Card p={0}>
            {!admin ? <EmptyState title={t('noPermission')} /> : (
              <QueryState query={tokens} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('emptyTitle')} description={t('emptyText')} />}>
                {(rows) => (
                  <Table.ScrollContainer minWidth={900}>
                    <Table verticalSpacing="sm">
                      <Table.Thead><Table.Tr><Table.Th>{tc('name')}</Table.Th><Table.Th>{t('scopes')}</Table.Th><Table.Th>{t('restrictions')}</Table.Th><Table.Th>{t('expiresCol')}</Table.Th><Table.Th>{tc('lastUsed')}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                      <Table.Tbody>{rows.map((k) => (
                        <Table.Tr key={k.id} opacity={k.active ? 1 : 0.55}>
                          <Table.Td><Text size="sm" fw={600}>{k.name}</Text><Text size="xs" c="dimmed" className="rn-mono">{k.prefix} · {k.kind.toUpperCase()}</Text></Table.Td>
                          <Table.Td><Group gap={4} maw={360}>{k.scopes.map((s) => <Badge key={s} size="xs" variant="outline">{s}</Badge>)}</Group></Table.Td>
                          <Table.Td><Text size="xs">{k.identityIds || k.mailboxIds ? t('restrictedTo', { identities: k.identityIds?.length ?? 0, mailboxes: k.mailboxIds?.length ?? 0 }) : t('unrestricted')}</Text></Table.Td>
                          <Table.Td><Text size="xs">{k.revokedAt ? t('revokedAt', { date: formatDate(k.revokedAt) }) : k.expiresAt ? formatDate(k.expiresAt, false) : t('noExpiry')}</Text></Table.Td>
                          <Table.Td><Text size="xs" c="dimmed">{k.lastUsedAt ? `${fromNow(k.lastUsedAt)} · ${k.lastUsedIp ?? ''}` : tc('never')}</Text></Table.Td>
                          <Table.Td>{k.active && <ActionIcon variant="subtle" color="red" aria-label={t('revoke')} onClick={() => confirmAction({ title: t('revokeTitle'), message: t('revokeText'), confirm: t('revoke'), cancel: tc('cancel'), danger: true, onConfirm: () => revoke.mutate(k.id) })}><IconBan size={16} /></ActionIcon>}</Table.Td>
                        </Table.Tr>
                      ))}</Table.Tbody>
                    </Table>
                  </Table.ScrollContainer>
                )}
              </QueryState>
            )}
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="tools">
          <Card p={0}>
            <Table verticalSpacing="xs">
              <Table.Thead><Table.Tr><Table.Th>{t('tool')}</Table.Th><Table.Th>{t('group')}</Table.Th><Table.Th>{t('requiredScope')}</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>{MCP_TOOLS.map((tool) => <Table.Tr key={tool.name}><Table.Td><Code>{tool.name}</Code></Table.Td><Table.Td>{t(`groups.${tool.group}`)}</Table.Td><Table.Td><Badge variant="outline" color={tool.group === 'administration' ? 'orange' : 'gray'}>{tool.scope}</Badge></Table.Td></Table.Tr>)}</Table.Tbody>
            </Table>
          </Card>
        </Tabs.Panel>
        <Tabs.Panel value="connect">
          <Stack maw={860}>
            <Card><Title order={5} mb="xs">{t('stdio')}</Title><Text size="sm" mb="sm">{t('stdioHelp')}</Text><Code block className="rn-mono">{configSnippets('rn_xxxxxxxxxx_…', apiUrl, null).stdio}</Code></Card>
            <Card><Title order={5} mb="xs">{t('http')}</Title><Text size="sm" mb="sm">{t('httpHelp')}</Text><Code block className="rn-mono">{configSnippets('rn_xxxxxxxxxx_…', apiUrl, system.data?.mcp.publicUrl ?? null).http}</Code></Card>
            <Alert color="blue">{t('hermesHelp')}</Alert>
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="audit">
          <Card p={0}>
            <QueryState query={audit} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title={t('noAudit')} />}>
              {(res) => (
                <Table verticalSpacing="xs">
                  <Table.Thead><Table.Tr><Table.Th>{t('when')}</Table.Th><Table.Th>{t('tool')}</Table.Th><Table.Th>{t('actor')}</Table.Th><Table.Th>IP</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>{res.data.map((a) => <Table.Tr key={a.id}><Table.Td><Text size="xs">{formatDate(a.createdAt)}</Text></Table.Td><Table.Td><Code>{a.targetId}</Code></Table.Td><Table.Td><Text size="xs">{a.actorLabel}</Text></Table.Td><Table.Td><Text size="xs">{a.ip}</Text></Table.Td></Table.Tr>)}</Table.Tbody>
                </Table>
              )}
            </QueryState>
          </Card>
        </Tabs.Panel>
      </Tabs>
    </>
  )
}
