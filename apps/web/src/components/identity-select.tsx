'use client'
import { Select, type SelectProps } from '@mantine/core'
import { useApiQuery } from '@/lib/hooks'
import type { Identity } from '@/lib/types'

export function IdentitySelect({ sendOnly, ...props }: Omit<SelectProps, 'data'> & { sendOnly?: boolean }) {
  const query = useApiQuery<Identity[]>(['identities'], '/identities')
  return <Select data={(query.data ?? []).filter((i) => !sendOnly || i.canSend).map((i) => ({ value: i.id, label: i.address }))} searchable clearable {...props} />
}
