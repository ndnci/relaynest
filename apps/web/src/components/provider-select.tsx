'use client'
import { Group, Select, Text, type SelectProps } from '@mantine/core'
import { useApiQuery } from '@/lib/hooks'
import type { ProviderConnection } from '@/lib/types'
import { ProviderLogo } from './provider-logo'

/** Select a provider connection of a kind, optionally filtered by capability. */
export function ProviderSelect({ kind, capability, ...props }: Omit<SelectProps, 'data'> & { kind: ProviderConnection['kind']; capability?: string }) {
  const query = useApiQuery<ProviderConnection[]>(['providers', kind], `/providers?kind=${kind}`)
  const rows = (query.data ?? []).filter((p) => !capability || p.capabilities[capability])
  const data = rows.map((p) => ({ value: p.id, label: `${p.name} · ${p.providerName}` }))
  const selected = rows.find((p) => p.id === props.value)
  return (
    <Select
      data={data}
      searchable
      clearable
      leftSection={selected ? <ProviderLogo providerKey={selected.providerKey} kind={selected.kind} size="xs" /> : undefined}
      renderOption={({ option }) => {
        const p = rows.find((r) => r.id === option.value)
        return (
          <Group gap="sm" wrap="nowrap">
            {p && <ProviderLogo providerKey={p.providerKey} kind={p.kind} size="xs" />}
            <Text size="sm">{option.label}</Text>
          </Group>
        )
      }}
      {...props}
    />
  )
}
