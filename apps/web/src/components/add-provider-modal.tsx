'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Alert, Anchor, Badge, Button, Card, Group, List, Modal, SimpleGrid, Stack, Switch, Text, TextInput, UnstyledButton } from '@mantine/core'
import { IconPlugConnected } from '@tabler/icons-react'
import { ProviderConfigForm, defaultsFor } from './provider-config-form'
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
    <Modal opened={opened} onClose={reset} title={def ? t('configureTitle', { name: def.displayName }) : t('chooseTitle')} size="xl">
      {!def ? (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {(defs.data ?? []).map((d) => (
            <UnstyledButton key={d.key} onClick={() => { setDef(d); setName(d.displayName); setConfig(defaultsFor(d.configFields)) }}>
              <Card h="100%">
                <Group justify="space-between"><Text fw={600}>{d.displayName}</Text>{d.maturity === 'beta' && <Badge color="orange">{tc('beta')}</Badge>}</Group>
                <Text size="sm" c="dimmed" mt={4}>{d.description}</Text>
              </Card>
            </UnstyledButton>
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
