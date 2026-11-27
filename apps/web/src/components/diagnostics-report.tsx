'use client'
import { Alert, Badge, Card, Code, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { IconAlertTriangle, IconInfoCircle, IconAlertOctagon } from '@tabler/icons-react'
import { useTranslations } from 'next-intl'
import type { Diagnostics } from '@/lib/types'
import { formatDate } from '@/lib/format'

const ICON = { critical: IconAlertOctagon, warning: IconAlertTriangle, info: IconInfoCircle }
const COLOR = { critical: 'red', warning: 'orange', info: 'blue' }

/** Full public-DNS diagnostic report of a domain. */
export function DiagnosticsReport({ diagnostics }: { diagnostics: Diagnostics }) {
  const t = useTranslations('diagnostics')
  const d = diagnostics
  return (
    <Stack>
      {d.findings.filter((f) => f.severity !== 'info').map((f) => {
        const Icon = ICON[f.severity]
        return (
          <Alert key={f.code} color={COLOR[f.severity]} icon={<Icon size={18} />} title={t.has(`finding.${f.code}`) ? t(`finding.${f.code}`) : f.code}>
            <Text size="sm">{f.message}</Text>
          </Alert>
        )
      })}
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card>
          <Title order={5} mb="xs">{t('mx')}</Title>
          {d.mx.length === 0 ? <Text size="sm" c="dimmed">{t('noMx')}</Text> : d.mx.map((m) => <Text key={m.exchange} size="sm" className="rn-mono">{m.priority} {m.exchange}</Text>)}
          {d.detectedProviders.length > 0 && (
            <Group gap={6} mt="sm">
              <Text size="xs" c="dimmed">{t('detected')}</Text>
              {d.detectedProviders.map((p) => <Badge key={p.id} color={p.hostsMailboxes ? 'orange' : 'gray'}>{p.name}</Badge>)}
            </Group>
          )}
        </Card>
        <Card>
          <Title order={5} mb="xs">{t('spf')}</Title>
          {d.spf.records.length === 0 ? <Text size="sm" c="dimmed">{t('noSpf')}</Text> : d.spf.records.map((r) => <Code key={r} block className="rn-mono">{r}</Code>)}
          {d.spf.lookups !== null && <Text size="xs" c="dimmed" mt={6}>{t('lookups', { count: d.spf.lookups })}</Text>}
        </Card>
        <Card>
          <Title order={5} mb="xs">{t('dmarc')}</Title>
          {d.dmarc.record ? <Code block className="rn-mono">{d.dmarc.record}</Code> : <Text size="sm" c="dimmed">{t('noDmarc')}</Text>}
        </Card>
        <Card>
          <Title order={5} mb="xs">{t('dkim')}</Title>
          {d.dkim.length === 0 ? <Text size="sm" c="dimmed">{t('noDkim')}</Text> : d.dkim.map((k) => <Text key={k.selector} size="sm"><Badge mr={6}>{k.selector}</Badge><Text span size="xs" className="rn-mono">{k.record.slice(0, 80)}</Text></Text>)}
        </Card>
      </SimpleGrid>
      <Text size="xs" c="dimmed">{t('nameservers', { list: d.nameservers.join(', ') || '—', zone: d.nameserverZone ?? '—', date: formatDate(d.checkedAt) })}</Text>
    </Stack>
  )
}
