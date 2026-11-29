'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Anchor, Badge, Card, Group, SimpleGrid, Stack, Table, Text, ThemeIcon, Title, Alert } from '@mantine/core'
import { BarChart } from '@mantine/charts'
import { IconAlertTriangle, IconArrowDownLeft, IconArrowUpRight, IconAt, IconChevronRight, IconPlugConnected, IconMailFast, IconWorldWww, IconDatabase } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { QueryState } from '@/components/query-state'
import { StatusBadge } from '@/components/status-badge'
import { useApiQuery } from '@/lib/hooks'
import { formatBytes, fromNow } from '@/lib/format'

interface Overview {
  counts: { domains: number; identities: number; mailboxes: number }
  volume30d: { inbound: number; outbound: number; failed: number; bounced: number; complained: number }
  rates: { bounceRate: number; complaintRate: number; successRate: number }
  daily: Array<{ day: string; inbound: number; outbound: number; failed: number }>
  storage: { objects: number; bytes: number }
  pipeline: { pendingEvents: number; deadEvents: number }
  providers: Array<{ id: string; name: string; kind: string; providerKey: string; status: string; lastCheckedAt: string | null }>
  activity: Array<{ id: string; action: string; actorType: string; actorLabel: string | null; targetType: string | null; createdAt: string }>
}

function Stat({ label, value, icon: Icon, hint, color = 'nest' }: { label: string; value: string | number; icon: typeof IconAt; hint?: string; color?: string }) {
  return (
    <Card>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Stack gap={2}>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>{label}</Text>
          <Text fw={700} fz={28} lh={1.1}>{value}</Text>
          {hint && <Text size="xs" c="dimmed">{hint}</Text>}
        </Stack>
        <ThemeIcon variant="light" color={color} size={38} radius="md"><Icon size={20} /></ThemeIcon>
      </Group>
    </Card>
  )
}

const pct = (v: number) => `${(v * 100).toFixed(2)}%`

export default function OverviewPage() {
  const t = useTranslations('overview')
  const query = useApiQuery<Overview>(['overview'], '/overview', { refetchInterval: 30_000 })
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} docsPath="guide/quick-start" />
      <QueryState query={query}>
        {(o) => (
          <Stack gap="lg">
            {o.counts.domains === 0 && (
              <Card>
                <Title order={4}>{t('gettingStarted')}</Title>
                <Text size="sm" c="dimmed" mb="md">{t('gettingStartedText')}</Text>
                <SimpleGrid cols={{ base: 1, sm: 3 }}>
                  {[
                    { href: '/providers', icon: IconPlugConnected, label: t('stepProvider') },
                    { href: '/domains/new', icon: IconWorldWww, label: t('stepDomain') },
                    { href: '/identities', icon: IconAt, label: t('stepIdentity') },
                  ].map((step, index) => (
                    <Card key={step.href} component={Link} href={step.href} className="rn-card-interactive" padding="md">
                      <Group wrap="nowrap" gap="sm">
                        <ThemeIcon variant="light" size={36} radius="md"><step.icon size={20} /></ThemeIcon>
                        <Stack gap={0} className="min-w-0">
                          <Text size="xs" c="dimmed" fw={600}>{t('stepNumber', { step: index + 1 })}</Text>
                          <Text size="sm" fw={600}>{step.label}</Text>
                        </Stack>
                        <IconChevronRight size={16} style={{ marginLeft: 'auto', flexShrink: 0 }} />
                      </Group>
                    </Card>
                  ))}
                </SimpleGrid>
              </Card>
            )}
            {o.pipeline.deadEvents > 0 && (
              <Alert color="red" icon={<IconAlertTriangle size={18} />} title={t('deadEvents', { count: o.pipeline.deadEvents })}>
                <Anchor component={Link} href="/settings?tab=events" size="sm">{t('reviewEvents')}</Anchor>
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }}>
              <Stat label={t('domains')} value={o.counts.domains} icon={IconWorldWww} />
              <Stat label={t('identities')} value={o.counts.identities} icon={IconAt} />
              <Stat label={t('mailboxes')} value={o.counts.mailboxes} icon={IconMailFast} />
              <Stat label={t('storage')} value={formatBytes(o.storage.bytes)} hint={t('objects', { count: o.storage.objects })} icon={IconDatabase} />
            </SimpleGrid>
            <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }}>
              <Stat label={t('incoming30')} value={o.volume30d.inbound} icon={IconArrowDownLeft} color="teal" />
              <Stat label={t('outgoing30')} value={o.volume30d.outbound} icon={IconArrowUpRight} color="blue" />
              <Stat label={t('failed30')} value={o.volume30d.failed} icon={IconAlertTriangle} color="red" hint={t('pending', { count: o.pipeline.pendingEvents })} />
              <Stat label={t('bounces30')} value={`${o.volume30d.bounced} / ${o.volume30d.complained}`} hint={t('rates', { bounce: pct(o.rates.bounceRate), complaint: pct(o.rates.complaintRate) })} icon={IconAlertTriangle} color="orange" />
            </SimpleGrid>
            <Card>
              <Title order={4} mb="md">{t('volume')}</Title>
              {o.daily.length === 0 ? (
                <Text size="sm" c="dimmed">{t('noVolume')}</Text>
              ) : (
                <BarChart h={240} data={o.daily} dataKey="day" withLegend series={[{ name: 'inbound', label: t('inbound'), color: 'teal.6' }, { name: 'outbound', label: t('outbound'), color: 'nest.6' }, { name: 'failed', label: t('failed'), color: 'red.6' }]} />
              )}
            </Card>
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              <Card>
                <Group justify="space-between" mb="sm">
                  <Title order={4}>{t('providerHealth')}</Title>
                  <Anchor component={Link} href="/providers" size="sm">{t('manage')}</Anchor>
                </Group>
                {o.providers.length === 0 ? (
                  <Text size="sm" c="dimmed">{t('noProviders')}</Text>
                ) : (
                  <Table>
                    <Table.Tbody>
                      {o.providers.map((p) => (
                        <Table.Tr key={p.id}>
                          <Table.Td><Text size="sm" fw={500}>{p.name}</Text><Text size="xs" c="dimmed">{p.kind} · {p.providerKey}</Text></Table.Td>
                          <Table.Td><StatusBadge status={p.status} /></Table.Td>
                          <Table.Td><Text size="xs" c="dimmed">{fromNow(p.lastCheckedAt)}</Text></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
              </Card>
              <Card>
                <Title order={4} mb="sm">{t('activity')}</Title>
                {o.activity.length === 0 ? (
                  <Text size="sm" c="dimmed">{t('noActivity')}</Text>
                ) : (
                  <Stack gap={8}>
                    {o.activity.map((a) => (
                      <Group key={a.id} justify="space-between" wrap="nowrap">
                        <Group gap={8} wrap="nowrap" className="min-w-0">
                          <Badge variant="outline" size="sm">{a.action}</Badge>
                          <Text size="sm" truncate>{a.actorLabel ?? a.actorType}</Text>
                        </Group>
                        <Text size="xs" c="dimmed" className="shrink-0">{fromNow(a.createdAt)}</Text>
                      </Group>
                    ))}
                  </Stack>
                )}
              </Card>
            </SimpleGrid>
          </Stack>
        )}
      </QueryState>
    </>
  )
}
