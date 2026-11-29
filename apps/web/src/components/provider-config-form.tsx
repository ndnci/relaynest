'use client'
import { useTranslations } from 'next-intl'
import { NumberInput, PasswordInput, Select, Stack, Switch, TextInput, Textarea } from '@mantine/core'
import type { ConfigField } from '@/lib/types'
import { humanize } from '@/lib/format'

/** Renders a provider configuration form from the adapter's field descriptors. */
export function ProviderConfigForm({ providerKey, fields, values, onChange, secretsSet = {} }: { providerKey: string; fields: ConfigField[]; values: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; secretsSet?: Record<string, boolean> }) {
  const t = useTranslations('providerFields')
  const label = (key: string) => (t.has(`${providerKey}.${key}`) ? t(`${providerKey}.${key}`) : t.has(`common.${key}`) ? t(`common.${key}`) : humanize(key))
  const set = (key: string, value: unknown) => onChange({ ...values, [key]: value })
  return (
    <Stack gap="sm">
      {visibleFields(fields, values).map((f) => {
          const value = values[f.key] ?? f.default
          const common = { key: f.key, label: label(f.key), required: f.required && !(f.type === 'secret' && secretsSet[f.key]), placeholder: f.placeholder }
          switch (f.type) {
            case 'boolean':
              return <Switch {...common} checked={Boolean(value)} onChange={(e) => set(f.key, e.currentTarget.checked)} />
            case 'select':
              return <Select {...common} data={f.options ?? []} value={(value as string) ?? null} onChange={(v) => set(f.key, v)} allowDeselect={!f.required} />
            case 'number':
              return <NumberInput {...common} value={(value as number) ?? ''} onChange={(v) => set(f.key, v === '' ? undefined : Number(v))} />
            case 'secret':
              return <PasswordInput {...common} description={secretsSet[f.key] ? t('common.secretKept') : undefined} value={(values[f.key] as string) ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)} autoComplete="off" />
            case 'textarea':
              return <Textarea {...common} autosize minRows={3} value={(value as string) ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)} />
            default:
              return <TextInput {...common} type={f.type === 'url' ? 'url' : 'text'} value={(value as string) ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)} />
          }
        })}
    </Stack>
  )
}

function fieldDefault(fields: ConfigField[], key: string) {
  return fields.find((f) => f.key === key)?.default
}

/** Fields whose `showWhen` condition matches the current values. */
export function visibleFields(fields: ConfigField[], values: Record<string, unknown>): ConfigField[] {
  return fields.filter((f) => !f.showWhen || f.showWhen.equals.includes((values[f.showWhen.field] ?? fieldDefault(fields, f.showWhen.field)) as string | boolean))
}

/** Whether every visible required field has a value. */
export function requiredFieldsFilled(fields: ConfigField[], values: Record<string, unknown>): boolean {
  return visibleFields(fields, values)
    .filter((f) => f.required && f.type !== 'boolean')
    .every((f) => {
      const value = values[f.key] ?? f.default
      return value !== undefined && value !== null && String(value).trim() !== ''
    })
}

/** Initial values from field defaults. */
export function defaultsFor(fields: ConfigField[]): Record<string, unknown> {
  return Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]))
}
