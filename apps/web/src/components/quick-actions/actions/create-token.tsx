'use client'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Group, MultiSelect, NumberInput, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core'
import { IconId, IconKey, IconListCheck, IconLock, IconShieldCheck } from '@tabler/icons-react'
import { SCOPES, SCOPE_PRESETS, type ScopePreset } from '@relaynest/shared'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { CopyValue } from '@/components/copy-value'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { ApiToken, Identity, Mailbox } from '@/lib/types'
import type { QuickActionProps } from '../types'

const INITIAL = {
  name: '',
  kind: 'mcp' as 'mcp' | 'api',
  expiresInDays: 90 as number | string,
  preset: 'agent' as ScopePreset | 'custom',
  scopes: [...SCOPE_PRESETS.agent] as string[],
  identityIds: [] as string[],
  mailboxIds: [] as string[],
}

export function CreateTokenWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createToken')
  const tm = useTranslations('mcp')
  const tc = useTranslations('common')
  const w = useWizard<typeof INITIAL, { token: ApiToken; value: string }>(INITIAL, onClose)
  const { values: v, set, patch } = w
  const identities = useApiQuery<Identity[]>(['identities'], '/identities')
  const mailboxes = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  const restricted = v.identityIds.length > 0 || v.mailboxIds.length > 0
  const create = useApiMutation(
    () => api<{ token: ApiToken; value: string }>('/tokens', { body: { name: v.name, kind: v.kind, scopes: v.scopes, identityIds: v.identityIds.length ? v.identityIds : null, mailboxIds: v.mailboxIds.length ? v.mailboxIds : null, expiresInDays: Number(v.expiresInDays) || null } }),
    { invalidate: [['tokens']], onSuccess: w.setResult }
  )
  const steps: WizardStep[] = [
    {
      id: 'basics',
      icon: IconId,
      label: t('steps.basics'),
      description: t('descriptions.basics'),
      help: t('help.basics'),
      done: v.name.trim().length > 0,
      content: (
        <Stack>
          <TextInput label={tc('name')} placeholder={t('namePlaceholder')} value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
          <SegmentedControl value={v.kind} onChange={(k) => set('kind', k as typeof v.kind)} data={[{ value: 'mcp', label: tm('kindMcp') }, { value: 'api', label: tm('kindApi') }]} />
          <NumberInput label={tm('expires')} description={tm('expiresHint')} min={1} max={3650} value={v.expiresInDays} onChange={(n) => set('expiresInDays', n)} />
        </Stack>
      ),
    },
    {
      id: 'scopes',
      icon: IconShieldCheck,
      label: t('steps.scopes'),
      description: t('scopeCount', { count: v.scopes.length }),
      help: t('help.scopes'),
      done: v.scopes.length > 0,
      content: (
        <Stack>
          <Select label={tm('preset')} allowDeselect={false} data={[...Object.keys(SCOPE_PRESETS).map((p) => ({ value: p, label: tm(`presets.${p}`) })), { value: 'custom', label: tm('presets.custom') }]} value={v.preset} onChange={(p) => { if (!p) return; patch(p === 'custom' ? { preset: 'custom' } : { preset: p as ScopePreset, scopes: [...SCOPE_PRESETS[p as ScopePreset]] }) }} />
          <MultiSelect label={tm('scopes')} data={[...SCOPES]} searchable value={v.scopes} onChange={(s) => patch({ scopes: s, preset: 'custom' })} />
        </Stack>
      ),
    },
    {
      id: 'restrictions',
      icon: IconLock,
      label: t('steps.restrictions'),
      description: restricted ? t('restrictedYes') : t('restrictedNo'),
      help: t('help.restrictions'),
      optional: true,
      done: restricted,
      content: (
        <Stack>
          <MultiSelect label={tm('restrictIdentities')} description={tm('restrictHint')} data={(identities.data ?? []).map((i) => ({ value: i.id, label: i.address }))} searchable clearable value={v.identityIds} onChange={(x) => set('identityIds', x)} />
          <MultiSelect label={tm('restrictMailboxes')} data={(mailboxes.data ?? []).map((m) => ({ value: m.id, label: m.name }))} searchable clearable value={v.mailboxIds} onChange={(x) => set('mailboxIds', x)} />
          {restricted && v.scopes.some((s) => s.endsWith(':write') || s.endsWith(':manage')) && <Alert color="yellow">{tm('restrictedAdmin')}</Alert>}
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
            { label: tc('name'), value: v.name || null, step: 0 },
            { label: tc('type'), value: v.kind === 'mcp' ? tm('kindMcp') : tm('kindApi'), step: 0 },
            { label: tm('expires'), value: v.expiresInDays ? t('expiresIn', { days: Number(v.expiresInDays) }) : t('neverExpires'), step: 0 },
            { label: tm('scopes'), value: v.scopes.length ? <Group gap={4}>{v.scopes.map((s) => <Badge key={s} size="sm" variant="outline">{s}</Badge>)}</Group> : null, step: 1 },
            { label: t('steps.restrictions'), value: restricted ? t('restrictionSummary', { identities: v.identityIds.length, mailboxes: v.mailboxIds.length }) : t('restrictedNo'), step: 2 },
          ]}
        />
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
      submitIcon={IconKey}
      onSubmit={() => create.mutate(undefined)}
      submitting={create.isPending}
      result={w.result && (
        <Stack>
          <Alert color="orange" icon={<IconKey size={18} />}>{tm('tokenOnce')}</Alert>
          <CopyValue value={w.result.value} />
          <Text size="xs" c="dimmed">{t('configHint')}</Text>
        </Stack>
      )}
    />
  )
}
