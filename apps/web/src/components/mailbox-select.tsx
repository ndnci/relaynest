'use client'
import { Select, type SelectProps } from '@mantine/core'
import { useApiQuery } from '@/lib/hooks'
import type { Mailbox } from '@/lib/types'

export function MailboxSelect(props: Omit<SelectProps, 'data'>) {
  const query = useApiQuery<Mailbox[]>(['mailboxes'], '/mailboxes')
  return <Select data={(query.data ?? []).map((m) => ({ value: m.id, label: m.name }))} searchable clearable {...props} />
}
