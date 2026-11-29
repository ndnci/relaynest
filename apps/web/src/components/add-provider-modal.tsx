'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Alert, Anchor, Badge, Button, Card, Group, List, Modal, SimpleGrid, Stack, Switch, Text, TextInput } from '@mantine/core'
import { IconPlugConnected } from '@tabler/icons-react'
import { ProviderConfigForm, defaultsFor } from './provider-config-form'
import { ProviderLogo } from './provider-logo'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api, ApiError } from '@/lib/api'
import type { ProviderConnection, ProviderDefinition } from '@/lib/types'

export function AddProviderModal({ kind, opened, onClose }: { kind: ProviderDefinition['kind']; opened: boolean; onClose: () => void }) {
  const t = useTranslations('providers')
  const tc = useTranslations('common')
  const defs = useApiQuery<ProviderDefinition[]>(['provider-definitions', kind], `/provider-definitions?kind=${kind}`)
  const [def, setDef] = useState<ProviderDefinition | null>(null)
  const [name, setName] = useState('')
  const [config, setConfig] = useState<Record<string, unknown>>({})
  const [isDefault, setIsDefault] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message?: string } | null>(null)
  const reset = () => { setDef(null); setName(''); setConfig({}); setTestResult(null); setIsDefault(false); onClose() }
  const test = useApiMutation(() => api<{ ok: boolean; message?: string }>('/providers/test', { body: { kind, providerKey: def!.key, config } }), { onSuccess: setTestResult, silentError: true })
  const create = useApiMutation(() => api<ProviderConnection>('/providers', { body: { kind, providerKey: def!.key, name, config, isDefault } }), { invalidate: [['providers']], success: t('created'), onSuccess: reset, silentError: true })
  const error = (create.error ?? test.error) as ApiError | null
  const details = error?.errors?.[0]?.details as Array<{ field: string; message: string }> | undefined
  return (
    <Modal opened={opened} onClose={reset} title={def ? <Group gap="sm"><ProviderLogo providerKey={def.key} kind={def.kind} size="sm" />{t('configureTitle', { name: def.displayName })}</Group> : t('chooseTitle')} size="xl">
      {!def ? (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {(defs.data ?? []).map((d) => (
            <Card key={d.key} component="button" type="button" h="100%" className="rn-card-interactive" onClick={() => { setDef(d); setName(d.displayName); setConfig(defaultsFor(d.configFields)) }}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Group gap="sm" wrap="nowrap"><ProviderLogo providerKey={d.key} kind={d.kind} /><Text fw={600}>{d.displayName}</Text></Group>
                {d.maturity === 'beta' && <Badge color="orange">{tc('beta')}</Badge>}
              </Group>
              <Text size="sm" c="dimmed" mt="xs">{d.description}</Text>
            </Card>
          ))}
        </SimpleGrid>
      ) : (
        <Stack>
          <Text size="sm" c="dimmed">{def.description} <Anchor href={def.docsUrl} target="_blank" rel="noreferrer" size="sm">{tc('docs')}</Anchor></Text>
          <Alert color="gray" title={t('limitations')}><List size="sm">{def.limitations.map((l) => <List.Item key={l}>{l}</List.Item>)}</List></Alert>
          <TextInput label={t('connectionName')} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <ProviderConfigForm providerKey={def.key} fields={def.configFields} values={config} onChange={setConfig} />
          <Switch label={t('makeDefault')} checked={isDefault} onChange={(e) => setIsDefault(e.currentTarget.checked)} />
          <Text size="xs" c="dimmed">{t('secretsNote')}</Text>
          {testResult && <Alert color={testResult.ok ? 'teal' : 'red'}>{testResult.ok ? t('testOk', { message: testResult.message ?? '' }) : t('testFailed', { message: testResult.message ?? '' })}</Alert>}
          {error && <Alert color="red">{error.message}{details && <List size="xs" mt={4}>{details.map((d) => <List.Item key={d.field + d.message}>{d.field}: {d.message}</List.Item>)}</List>}</Alert>}
          <Group justify="space-between">
            <Button variant="default" onClick={() => setDef(null)}>{tc('back')}</Button>
            <Group>
              <Button variant="light" leftSection={<IconPlugConnected size={16} />} loading={test.isPending} onClick={() => test.mutate(undefined)}>{t('testConnection')}</Button>
              <Button loading={create.isPending} disabled={!name} onClick={() => create.mutate(undefined)}>{tc('save')}</Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
