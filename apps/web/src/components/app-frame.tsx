'use client'
import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { ActionIcon, AppShell, Burger, Center, Group, Loader, Menu, NavLink, ScrollArea, Select, Text, Tooltip, useMantineColorScheme, UnstyledButton, Avatar } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconLayoutDashboard, IconWorldWww, IconAt, IconInbox, IconKey, IconPlugConnected, IconDatabase, IconRobot, IconSettings, IconSun, IconMoon, IconLogout, IconMailFast, IconChevronDown, IconBook, IconExternalLink,
} from '@tabler/icons-react'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import { docsUrl } from '@/lib/docs'
import { AssistantBubble } from '@/components/ai/assistant-bubble'
import { QuickActionsLauncher } from '@/components/quick-actions/quick-actions-launcher'
import { BrandWordmark } from '@/components/brand'

const NAV = [
  { href: '/overview', key: 'overview', icon: IconLayoutDashboard },
  { href: '/domains', key: 'domains', icon: IconWorldWww },
  { href: '/identities', key: 'identities', icon: IconAt },
  { href: '/inbox', key: 'inbox', icon: IconInbox },
  { href: '/mailboxes', key: 'mailboxes', icon: IconMailFast },
  { href: '/smtp', key: 'smtp', icon: IconKey },
  { href: '/providers', key: 'providers', icon: IconPlugConnected },
  { href: '/storage', key: 'storage', icon: IconDatabase },
  { href: '/mcp', key: 'mcp', icon: IconRobot },
  { href: '/settings', key: 'settings', icon: IconSettings },
] as const

export function AppFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [opened, { toggle, close }] = useDisclosure()
  const { session, workspace, loading, switchWorkspace } = useSession()
  const { colorScheme, toggleColorScheme } = useMantineColorScheme()

  useEffect(() => {
    if (!loading && !session) {
      api<{ needsSetup: boolean }>('/auth/status')
        .then((s) => router.replace(s.needsSetup ? '/setup' : '/login'))
        .catch(() => router.replace('/login'))
    }
  }, [loading, session, router])
  useEffect(close, [pathname, close])

  if (loading || !session || !workspace) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )
  }

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' })
    queryClient.clear()
    router.replace('/login')
  }

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="lg">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label={t('toggle')} />
            <Link href="/overview" aria-label="Relaynest" style={{ color: 'inherit', textDecoration: 'none' }}>
              <BrandWordmark />
            </Link>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <QuickActionsLauncher />
            {session.workspaces.length > 1 && (
              <Select size="xs" w={180} aria-label={t('workspace')} data={session.workspaces.map((w) => ({ value: w.id, label: w.name }))} value={workspace.id} onChange={(v) => v && switchWorkspace(v)} allowDeselect={false} />
            )}
            <Tooltip label={t('toggleTheme')}>
              <ActionIcon variant="default" size="lg" onClick={toggleColorScheme} aria-label={t('toggleTheme')}>
                {colorScheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
              </ActionIcon>
            </Tooltip>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <UnstyledButton aria-label={t('account')}>
                  <Group gap={6} wrap="nowrap">
                    <Avatar size="sm" radius="xl" color="nest">{(session.user.fullName ?? session.user.email).slice(0, 1).toUpperCase()}</Avatar>
                    <IconChevronDown size={14} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{session.user.email}</Menu.Label>
                <Menu.Label>{t('role', { role: workspace.role })}</Menu.Label>
                <Menu.Item component={Link} href="/settings" leftSection={<IconSettings size={14} />}>{t('settings')}</Menu.Item>
                <Menu.Item component="a" href={docsUrl()} target="_blank" rel="noreferrer" leftSection={<IconBook size={14} />} rightSection={<IconExternalLink size={12} />}>{t('documentation')}</Menu.Item>
                <Menu.Item color="red" leftSection={<IconLogout size={14} />} onClick={logout}>{t('logout')}</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="sm">
        <AppShell.Section grow component={ScrollArea}>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700} px="sm" mb={6}>{workspace.name}</Text>
          {NAV.map((item) => (
            <NavLink
              key={item.href}
              component={Link}
              href={item.href}
              label={t(item.key)}
              leftSection={<item.icon size={18} stroke={1.6} />}
              active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
              style={{ borderRadius: 'var(--mantine-radius-md)' }}
            />
          ))}
        </AppShell.Section>
        <AppShell.Section>
          <NavLink component="a" href={docsUrl()} target="_blank" rel="noreferrer" label={t('documentation')} leftSection={<IconBook size={18} stroke={1.6} />} rightSection={<IconExternalLink size={14} />} style={{ borderRadius: 'var(--mantine-radius-md)' }} />
          <Text size="xs" c="dimmed" px="sm" mt={6}>Relaynest 1.0</Text>
        </AppShell.Section>
      </AppShell.Navbar>
      <AppShell.Main>{children}</AppShell.Main>
      <AssistantBubble />
    </AppShell>
  )
}
