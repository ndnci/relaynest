'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Alert, Anchor, Badge, Button, Card, Group, List, SimpleGrid, Stack, Switch, Text, TextInput, ThemeIcon } from '@mantine/core'
import { IconCategory, IconDatabase, IconExternalLink, IconInbox, IconListCheck, IconMail, IconPlug, IconPlugConnected, IconSettings, IconWorldWww } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { ProviderConfigForm, defaultsFor, requiredFieldsFilled } from '@/components/provider-config-form'
import { ProviderLogo } from '@/components/provider-logo'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api, ApiError } from '@/lib/api'
import type { ProviderConnection, ProviderDefinition } from '@/lib/types'
import type { QuickActionProps } from '../types'

const KINDS = [
  { kind: 'email', icon: IconMail },
  { kind: 'dns', icon: IconWorldWww },
  { kind: 'mailbox', icon: IconInbox },
  { kind: 'storage', icon: IconDatabase },
] as const

type Kind = ProviderDefinition['kind']
const INITIAL = { kind: null as Kind | null, providerKey: null as string | null, name: '', config: {} as Record<string, unknown>, isDefault: false, test: null as { ok: boolean; message?: string } | null }

export function ConnectProviderWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.connectProvider')
  const tp = useTranslations('providers')
  const tc = useTranslations('common')
  const tw = useTranslations('wizard')
  const w = useWizard<typeof INITIAL, ProviderConnection>(INITIAL, onClose)
  const { values: v, set, patch } = w
  const defs = useApiQuery<ProviderDefinition[]>(['provider-definitions'], '/provider-definitions')
  const options = (defs.data ?? []).filter((d) => d.kind === v.kind)
  const def = defs.data?.find((d) => d.kind === v.kind && d.key === v.providerKey) ?? null
  const configured = Boolean(def && v.name.trim() && requiredFieldsFilled(def.configFields, v.config))

  const test = useApiMutation(() => api<{ ok: boolean; message?: string }>('/providers/test', { body: { kind: v.kind, providerKey: v.providerKey, config: v.config } }), { onSuccess: (r) => set('test', r), silentError: true })
  const create = useApiMutation(() => api<ProviderConnection>('/providers', { body: { kind: v.kind, providerKey: v.providerKey, name: v.name, config: v.config, isDefault: v.isDefault } }), { invalidate: [['providers']], onSuccess: w.setResult, silentError: true })
  const error = (create.error ?? test.error) as ApiError | null
  const details = error?.errors?.[0]?.details as Array<{ field: string; message: string }> | undefined

  const choose = (d: ProviderDefinition) => patch({ providerKey: d.key, name: d.displayName, config: defaultsFor(d.configFields), test: null })

  const steps: WizardStep[] = [
    {
      id: 'kind',
      icon: IconCategory,
      label: t('steps.kind'),
      description: v.kind ? tp(`kinds.${v.kind}`) : t('descriptions.kind'),
      help: t('help.kind'),
      done: Boolean(v.kind),
      content: (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {KINDS.map(({ kind, icon: KindIcon }) => (
            <Card key={kind} component="button" type="button" className="rn-card-interactive" data-selected={v.kind === kind || undefined} onClick={() => patch({ kind, providerKey: null, config: {}, test: null })}>
              <Group wrap="nowrap" align="flex-start">
                <ThemeIcon variant="light" size={38} radius="md"><KindIcon size={20} /></ThemeIcon>
                <Stack gap={2}>
                  <Text fw={600}>{tp(`kinds.${kind}`)}</Text>
                  <Text size="xs" c="dimmed">{tp(`kindHelp.${kind}`)}</Text>
                </Stack>
              </Group>
            </Card>
          ))}
        </SimpleGrid>
      ),
    },
    {
      id: 'provider',
      icon: IconPlug,
      label: t('steps.provider'),
      description: def?.displayName ?? t('descriptions.provider'),
      help: t('help.provider'),
      done: Boolean(def),
      content: !v.kind ? (
        <Alert color="gray">{t('chooseKindFirst')}</Alert>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {options.map((d) => (
            <Card key={d.key} component="button" type="button" className="rn-card-interactive" data-selected={v.providerKey === d.key || undefined} onClick={() => choose(d)}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Group gap="sm" wrap="nowrap"><ProviderLogo providerKey={d.key} kind={d.kind} /><Text fw={600}>{d.displayName}</Text></Group>
                {d.maturity === 'beta' && <Badge color="orange">{tc('beta')}</Badge>}
              </Group>
              <Text size="xs" c="dimmed" mt="xs" lineClamp={3}>{d.description}</Text>
            </Card>
          ))}
        </SimpleGrid>
      ),
    },
    {
      id: 'configure',
      icon: IconSettings,
      label: t('steps.configure'),
      description: t('descriptions.configure'),
      help: t('help.configure'),
      done: configured,
      content: !def ? (
        <Alert color="gray">{t('chooseProviderFirst')}</Alert>
      ) : (
        <Stack>
          <Group gap="xs">
            <Text size="sm" c="dimmed">{def.description}</Text>
            <Anchor href={def.docsUrl} target="_blank" rel="noreferrer" size="sm"><Group gap={4} component="span">{t('vendorDocs')}<IconExternalLink size={14} /></Group></Anchor>
          </Group>
          {def.limitations.length > 0 && <Alert color="gray" title={tp('limitations')}><List size="sm">{def.limitations.map((l) => <List.Item key={l}>{l}</List.Item>)}</List></Alert>}
          <TextInput label={tp('connectionName')} required value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
          <ProviderConfigForm providerKey={def.key} fields={def.configFields} values={v.config} onChange={(config) => patch({ config, test: null })} />
          <Switch label={tp('makeDefault')} checked={v.isDefault} onChange={(e) => set('isDefault', e.currentTarget.checked)} />
          <Text size="xs" c="dimmed">{tp('secretsNote')}</Text>
        </Stack>
      ),
    },
    {
      id: 'test',
      icon: IconPlugConnected,
      label: t('steps.test'),
      description: t('descriptions.test'),
      help: t('help.test'),
      optional: true,
      done: Boolean(v.test?.ok),
      error: v.test?.ok === false,
      loading: test.isPending,
      content: (
        <Stack>
          {!configured && <Alert color="gray">{t('configureFirst')}</Alert>}
          <Group><Button leftSection={<IconPlugConnected size={16} />} loading={test.isPending} disabled={!configured} onClick={() => test.mutate(undefined)}>{tp('testConnection')}</Button></Group>
          {v.test && <Alert color={v.test.ok ? 'teal' : 'red'}>{v.test.ok ? tp('testOk', { message: v.test.message ?? '' }) : tp('testFailed', { message: v.test.message ?? '' })}</Alert>}
          {test.error && <Alert color="red">{(test.error as ApiError).message}</Alert>}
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
        <Stack>
          <ReviewList
            onEdit={w.setActive}
            rows={[
              { label: t('steps.kind'), value: v.kind ? tp(`kinds.${v.kind}`) : null, step: 0 },
              { label: t('steps.provider'), value: def ? <Group gap="xs"><ProviderLogo providerKey={def.key} kind={def.kind} size="xs" />{def.displayName}</Group> : null, step: 1 },
              { label: tp('connectionName'), value: v.name || null, step: 2 },
              { label: tp('makeDefault'), value: v.isDefault ? tc('yes') : tc('no'), step: 2 },
              { label: t('steps.test'), value: v.test ? (v.test.ok ? t('testPassed') : t('testFailedShort')) : tw('skipped'), step: 3 },
            ]}
          />
          {create.error && <Alert color="red">{error?.message}{details && <List size="xs" mt={4}>{details.map((d) => <List.Item key={d.field + d.message}>{d.field}: {d.message}</List.Item>)}</List>}</Alert>}
        </Stack>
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
      submitIcon={IconPlugConnected}
      onSubmit={() => create.mutate(undefined)}
      submitting={create.isPending}
      result={
        w.result && (
          <Stack>
            <Text size="sm">{t('created', { name: w.result.name })}</Text>
            <Group><Button component={Link} href={`/providers/${w.result.id}`} variant="light" onClick={w.close}>{t('openProvider')}</Button></Group>
          </Stack>
        )
      }
    />
  )
}
