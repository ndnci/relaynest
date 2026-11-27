'use client'
import { Group, Text, ThemeIcon, SimpleGrid } from '@mantine/core'
import { IconCheck, IconX } from '@tabler/icons-react'
import { useTranslations } from 'next-intl'
import { humanize } from '@/lib/format'

/** Displays declared provider capabilities, making unsupported features explicit. */
export function CapabilityList({ capabilities }: { capabilities: Record<string, boolean | unknown> }) {
  const t = useTranslations('capabilities')
  const entries = Object.entries(capabilities).filter(([, v]) => typeof v === 'boolean') as Array<[string, boolean]>
  if (entries.length === 0) return <Text size="sm" c="dimmed">{t('unknown')}</Text>
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
      {entries.map(([key, value]) => (
        <Group key={key} gap={8} wrap="nowrap">
          <ThemeIcon size={18} radius="xl" color={value ? 'teal' : 'gray'} variant={value ? 'filled' : 'light'}>
            {value ? <IconCheck size={12} /> : <IconX size={12} />}
          </ThemeIcon>
          <Text size="sm" c={value ? undefined : 'dimmed'} td={value ? undefined : 'line-through'}>
            {t.has(key) ? t(key) : humanize(key)}
          </Text>
        </Group>
      ))}
    </SimpleGrid>
  )
}
