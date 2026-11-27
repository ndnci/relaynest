'use client'
import { Alert, Button, Center, Loader, Stack, Text, ThemeIcon } from '@mantine/core'
import { IconAlertTriangle, IconInbox } from '@tabler/icons-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'

/** Uniform loading / error / empty states for queries. */
export function QueryState<T>({ query, isEmpty, empty, children }: { query: UseQueryResult<T>; isEmpty?: (data: T) => boolean; empty?: ReactNode; children: (data: T) => ReactNode }) {
  const t = useTranslations('common')
  if (query.isLoading)
    return (
      <Center py="xl">
        <Loader size="sm" />
      </Center>
    )
  if (query.isError)
    return (
      <Alert color="red" icon={<IconAlertTriangle size={18} />} title={t('loadFailed')}>
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{(query.error as Error).message}</Text>
          <Button size="xs" variant="light" color="red" onClick={() => query.refetch()}>
            {t('retry')}
          </Button>
        </Stack>
      </Alert>
    )
  if (query.data === undefined) return null
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState title={t('empty')} />}</>
  return <>{children(query.data)}</>
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <Stack align="center" gap="xs" py={48} px="md">
      <ThemeIcon size={48} radius="xl" variant="light" color="gray">
        {icon ?? <IconInbox size={24} />}
      </ThemeIcon>
      <Text fw={600}>{title}</Text>
      {description && (
        <Text size="sm" c="dimmed" ta="center" maw={460}>
          {description}
        </Text>
      )}
      {action}
    </Stack>
  )
}
