'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Box, Button, Card, Group, Kbd, Modal, SimpleGrid, Stack, Text, TextInput, ThemeIcon, Title, Tooltip, ActionIcon } from '@mantine/core'
import { useDisclosure, useHotkeys, useMediaQuery } from '@mantine/hooks'
import { IconBolt, IconChevronRight, IconSearch } from '@tabler/icons-react'
import { useSession } from '@/lib/session'
import { QUICK_ACTIONS, QUICK_ACTION_GROUPS, type QuickAction } from './registry'

/** Header button opening a grid of guided actions; each card launches a step-by-step wizard. */
export function QuickActionsLauncher() {
  const t = useTranslations('quickActions')
  const router = useRouter()
  const { can } = useSession()
  const compact = useMediaQuery('(max-width: 62em)')
  const [opened, { open, close }] = useDisclosure()
  const [search, setSearch] = useState('')
  const [running, setRunning] = useState<QuickAction | null>(null)
  useHotkeys([['mod+K', () => (opened ? close() : open())]])

  const available = useMemo(() => QUICK_ACTIONS.filter((a) => can(a.scope)), [can])
  const query = search.trim().toLowerCase()
  const matches = available.filter((a) => !query || `${t(`items.${a.id}.title`)} ${t(`items.${a.id}.description`)}`.toLowerCase().includes(query))

  const launch = (action: QuickAction) => {
    close()
    setSearch('')
    if (action.href) router.push(action.href)
    else setRunning(action)
  }

  const Running = running?.component
  return (
    <>
      {compact ? (
        <Tooltip label={t('button')}>
          <ActionIcon variant="light" size="lg" onClick={open} aria-label={t('button')}><IconBolt size={18} /></ActionIcon>
        </Tooltip>
      ) : (
        <Button variant="light" size="xs" h={34} leftSection={<IconBolt size={16} />} rightSection={<Kbd size="xs">{t('shortcut')}</Kbd>} onClick={open}>{t('button')}</Button>
      )}
      <Modal opened={opened} onClose={close} size={920} title={<Group gap="sm"><ThemeIcon variant="light" radius="md"><IconBolt size={18} /></ThemeIcon><Text fw={700}>{t('title')}</Text></Group>}>
        <Stack gap="lg">
          <Text size="sm" c="dimmed">{t('subtitle')}</Text>
          <TextInput data-autofocus leftSection={<IconSearch size={16} />} placeholder={t('searchPlaceholder')} value={search} onChange={(e) => setSearch(e.currentTarget.value)} aria-label={t('searchPlaceholder')} />
          {matches.length === 0 && <Text size="sm" c="dimmed" ta="center" py="lg">{available.length === 0 ? t('noneAvailable') : t('noMatch')}</Text>}
          {QUICK_ACTION_GROUPS.map((group) => {
            const items = matches.filter((a) => a.group === group)
            if (items.length === 0) return null
            return (
              <Box key={group}>
                <Title order={6} c="dimmed" tt="uppercase" mb="xs">{t(`groups.${group}`)}</Title>
                <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
                  {items.map((a) => (
                    <Card key={a.id} component="button" type="button" padding="md" className="rn-card-interactive" onClick={() => launch(a)}>
                      <Group wrap="nowrap" align="flex-start" gap="sm">
                        <ThemeIcon variant="light" color={a.color} size={38} radius="md"><a.icon size={20} /></ThemeIcon>
                        <Stack gap={2} className="min-w-0" style={{ flex: 1 }}>
                          <Text size="sm" fw={650}>{t(`items.${a.id}.title`)}</Text>
                          <Text size="xs" c="dimmed" lineClamp={2}>{t(`items.${a.id}.description`)}</Text>
                        </Stack>
                        <IconChevronRight size={16} style={{ flexShrink: 0, opacity: 0.5 }} />
                      </Group>
                    </Card>
                  ))}
                </SimpleGrid>
              </Box>
            )
          })}
        </Stack>
      </Modal>
      {Running && <Running opened={Boolean(running)} onClose={() => setRunning(null)} />}
    </>
  )
}
