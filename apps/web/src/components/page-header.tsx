'use client'
import { ActionIcon, Group, Stack, Text, Title, Tooltip } from '@mantine/core'
import { IconHelp } from '@tabler/icons-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { docsUrl } from '@/lib/docs'

export function PageHeader({ title, description, actions, docsPath }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; docsPath?: string }) {
  const t = useTranslations('common')
  return (
    <Group justify="space-between" align="flex-start" mb="lg" wrap="wrap" gap="md">
      <Stack gap={4} className="min-w-0">
        <Group gap="xs" wrap="nowrap">
          <Title order={2}>{title}</Title>
          {docsPath && (
            <Tooltip label={t('openDocs')}>
              <ActionIcon component="a" href={docsUrl(docsPath)} target="_blank" rel="noreferrer" variant="subtle" color="gray" aria-label={t('openDocs')}>
                <IconHelp size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        {description && (
          <Text c="dimmed" size="sm" maw={760}>
            {description}
          </Text>
        )}
      </Stack>
      {actions && <Group gap="sm">{actions}</Group>}
    </Group>
  )
}
