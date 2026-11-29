'use client'
import { Alert, Button, Code, Stack, Table, Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconShieldLock } from '@tabler/icons-react'
import { CopyValue } from './copy-value'

export interface SecretRow {
  label: string
  value: string
  secret?: boolean
}

/** Shows credentials that are displayed exactly once (passwords, tokens). */
export function showSecretOnce(opts: { title: string; warning: string; rows: SecretRow[]; footer?: React.ReactNode; closeLabel: string }) {
  const id = modals.open({
    title: opts.title,
    size: 'lg',
    closeOnClickOutside: false,
    children: (
      <Stack>
        <Alert color="orange" icon={<IconShieldLock size={18} />}>
          <Text size="sm">{opts.warning}</Text>
        </Alert>
        <SecretTable rows={opts.rows} />
        {opts.footer}
        <Button onClick={() => modals.close(id)}>{opts.closeLabel}</Button>
      </Stack>
    ),
  })
}

/** Table of credential rows with copy buttons, used inline (wizard results) and in the one-time modal. */
export function SecretTable({ rows }: { rows: SecretRow[] }) {
  return (
    <Table withRowBorders={false} verticalSpacing={6}>
      <Table.Tbody>
        {rows.map((row) => (
          <Table.Tr key={row.label}>
            <Table.Td w={160}>
              <Text size="sm" c="dimmed">
                {row.label}
              </Text>
            </Table.Td>
            <Table.Td>{row.secret ? <Code className="rn-mono">{row.value}</Code> : null}{row.secret ? <CopyValue value={row.value} label="" /> : <CopyValue value={row.value} />}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}
