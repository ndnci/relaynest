'use client'
import { Select, type SelectProps } from '@mantine/core'
import { useApiQuery } from '@/lib/hooks'
import type { ProviderConnection } from '@/lib/types'

/** Select a provider connection of a kind, optionally filtered by capability. */
export function ProviderSelect({ kind, capability, ...props }: Omit<SelectProps, 'data'> & { kind: ProviderConnection['kind']; capability?: string }) {
  const query = useApiQuery<ProviderConnection[]>(['providers', kind], `/providers?kind=${kind}`)
  const data = (query.data ?? [])
    .filter((p) => !capability || p.capabilities[capability])
    .map((p) => ({ value: p.id, label: `${p.name} · ${p.providerName}` }))
  return <Select data={data} searchable clearable {...props} />
}
