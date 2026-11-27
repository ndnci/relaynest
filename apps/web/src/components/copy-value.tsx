'use client'
import { ActionIcon, CopyButton, Group, Text, Tooltip } from '@mantine/core'
import { IconCheck, IconCopy } from '@tabler/icons-react'
import { useTranslations } from 'next-intl'

export function CopyValue({ value, mono = true, label }: { value: string; mono?: boolean; label?: string }) {
  const t = useTranslations('common')
  return (
    <Group gap={6} wrap="nowrap" className="min-w-0">
      <Text size="sm" className={mono ? 'rn-mono' : undefined} title={value}>
        {label ?? value}
      </Text>
      <CopyButton value={value} timeout={1500}>
        {({ copied, copy }) => (
          <Tooltip label={copied ? t('copied') : t('copy')} withArrow>
            <ActionIcon variant="subtle" color={copied ? 'teal' : 'gray'} onClick={copy} aria-label={t('copy')} size="sm">
              {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
            </ActionIcon>
          </Tooltip>
        )}
      </CopyButton>
    </Group>
  )
}
