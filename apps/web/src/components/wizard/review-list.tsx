'use client'
import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ActionIcon, Card, Group, Stack, Text, Tooltip } from '@mantine/core'
import { IconPencil } from '@tabler/icons-react'

export interface ReviewRow {
  label: string
  value: ReactNode
  /** Step index to jump to when editing this row. */
  step?: number
}

/** Summary of the values entered in a wizard, with shortcuts back to the step that owns each value. */
export function ReviewList({ rows, onEdit }: { rows: ReviewRow[]; onEdit: (step: number) => void }) {
  const t = useTranslations('wizard')
  return (
    <Card padding={0}>
      <Stack gap={0}>
        {rows.map((row, index) => (
          <Group key={row.label} justify="space-between" wrap="nowrap" px="md" py="sm" style={index > 0 ? { borderTop: '1px solid var(--mantine-color-default-border)' } : undefined}>
            <Group gap="md" wrap="nowrap" className="min-w-0" align="flex-start">
              <Text size="sm" c="dimmed" w={170} className="shrink-0">{row.label}</Text>
              <Text size="sm" fw={500} component="div" className="min-w-0" style={{ overflowWrap: 'anywhere' }}>{row.value ?? <Text span c="dimmed" size="sm">{t('notSet')}</Text>}</Text>
            </Group>
            {row.step !== undefined && (
              <Tooltip label={t('edit')}>
                <ActionIcon variant="subtle" color="gray" aria-label={t('edit')} onClick={() => onEdit(row.step!)}><IconPencil size={16} /></ActionIcon>
              </Tooltip>
            )}
          </Group>
        ))}
      </Stack>
    </Card>
  )
}
