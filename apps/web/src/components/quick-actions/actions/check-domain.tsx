'use client'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Button, Checkbox, Code, Group, Select, Stack, Table, Text } from '@mantine/core'
import { IconCloudUpload, IconExternalLink, IconRadar, IconRefresh, IconTools, IconWorldWww } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { useWizard } from '@/components/wizard/use-wizard'
import { StatusBadge } from '@/components/status-badge'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { api } from '@/lib/api'
import type { Domain } from '@/lib/types'
import type { QuickActionProps } from '../types'

interface PlanItem {
  recordId: string
  action: 'create' | 'merge_spf' | 'none' | 'conflict' | 'manual'
  record: { type: string; name: string; value: string; priority?: number | null }
  reason?: string
}
interface Plan { zone: string | null; items: PlanItem[]; readOnly: boolean }

const INITIAL = { domainId: null as string | null, checked: null as Domain | null, plan: null as Plan | null, selected: [] as string[] }

export function CheckDomainWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.checkDomain')
  const td = useTranslations('domainDetail')
  const router = useRouter()
  const w = useWizard<typeof INITIAL, { applied: string[] } | { manual: true }>(INITIAL, onClose)
  const { values: v, set, patch } = w
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const domain = domains.data?.find((d) => d.id === v.domainId)
  const automatic = Boolean(domain?.dnsProviderId)
  const records = v.checked?.records ?? []
  const failing = records.filter((r) => r.required && r.status !== 'valid')

  const check = useApiMutation(() => api<Domain>(`/domains/${v.domainId}/check`, { method: 'POST' }), { invalidate: [['domains']], onSuccess: (d) => patch({ checked: d, plan: null, selected: [] }) })
  const loadPlan = useApiMutation(() => api<Plan>(`/domains/${v.domainId}/dns/plan`), { onSuccess: (p) => patch({ plan: p, selected: p.items.filter((i) => i.action === 'create' || i.action === 'merge_spf').map((i) => i.recordId) }) })
  const apply = useApiMutation(() => api<{ applied: string[] }>(`/domains/${v.domainId}/dns/apply`, { body: { recordIds: v.selected, confirm: true } }), { invalidate: [['domains']], onSuccess: w.setResult })

  const steps: WizardStep[] = [
    {
      id: 'domain',
      icon: IconWorldWww,
      label: t('steps.domain'),
      description: domain?.name ?? t('descriptions.domain'),
      help: t('help.domain'),
      done: Boolean(domain),
      content: (
        <Stack>
          <Select label={t('domain')} data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))} value={v.domainId} onChange={(id) => patch({ domainId: id, checked: null, plan: null, selected: [] })} searchable />
          {domain && <Group gap="xs"><StatusBadge status={domain.status} /><Badge variant="outline">{automatic ? t('dnsAutomatic') : t('dnsManual')}</Badge></Group>}
        </Stack>
      ),
    },
    {
      id: 'check',
      icon: IconRadar,
      label: t('steps.check'),
      description: v.checked ? t('failingCount', { count: failing.length }) : t('descriptions.check'),
      help: t('help.check'),
      done: Boolean(v.checked),
      error: Boolean(v.checked && failing.length > 0),
      loading: check.isPending,
      content: !domain ? (
        <Alert color="gray">{t('chooseDomainFirst')}</Alert>
      ) : (
        <Stack>
          <Group><Button leftSection={<IconRefresh size={16} />} loading={check.isPending} onClick={() => check.mutate(undefined)}>{v.checked ? t('checkAgain') : t('runCheck')}</Button></Group>
          {v.checked && (
            <>
              <Alert color={failing.length ? 'orange' : 'teal'}>{failing.length ? t('someFailing', { count: failing.length }) : t('allValid')}</Alert>
              <Table.ScrollContainer minWidth={560}>
                <Table verticalSpacing={6}>
                  <Table.Thead><Table.Tr><Table.Th>{td('type')}</Table.Th><Table.Th>{td('host')}</Table.Th><Table.Th>{td('purpose')}</Table.Th><Table.Th>{td('status')}</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {records.map((r) => (
                      <Table.Tr key={r.id}>
                        <Table.Td><Badge variant="outline">{r.type}</Badge></Table.Td>
                        <Table.Td><Text size="xs" className="rn-mono">{r.name}</Text></Table.Td>
                        <Table.Td><Text size="xs">{td.has(`purposes.${r.purpose}`) ? td(`purposes.${r.purpose}`) : r.purpose}</Text></Table.Td>
                        <Table.Td><StatusBadge status={r.status} /></Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </>
          )}
        </Stack>
      ),
    },
    {
      id: 'fix',
      icon: IconTools,
      label: t('steps.fix'),
      description: automatic ? t('descriptions.fixAutomatic') : t('descriptions.fixManual'),
      help: automatic ? t('help.fixAutomatic') : t('help.fixManual'),
      done: false,
      content: !domain ? (
        <Alert color="gray">{t('chooseDomainFirst')}</Alert>
      ) : !automatic ? (
        <Stack>
          {failing.length === 0 && v.checked ? <Alert color="teal">{t('nothingToFix')}</Alert> : <Alert color="nest">{t('manualText')}</Alert>}
          {failing.map((r) => (
            <Stack key={r.id} gap={2}>
              <Group gap="xs"><Badge variant="outline">{r.type}</Badge><Code>{r.name}</Code></Group>
              <Code block className="rn-mono">{r.suggestedValue ?? r.value}</Code>
            </Stack>
          ))}
        </Stack>
      ) : (
        <Stack>
          <Group><Button variant="light" leftSection={<IconRefresh size={16} />} loading={loadPlan.isPending} onClick={() => loadPlan.mutate(undefined)}>{v.plan ? t('reloadPlan') : t('loadPlan')}</Button></Group>
          {v.plan?.readOnly && <Alert color="yellow">{td('readOnly')}</Alert>}
          {v.plan && v.plan.items.filter((i) => i.action !== 'none').length === 0 && <Alert color="teal">{t('nothingToFix')}</Alert>}
          {v.plan?.items.filter((i) => i.action !== 'none').map((item) => {
            const applicable = item.action === 'create' || item.action === 'merge_spf'
            return (
              <Checkbox
                key={item.recordId}
                disabled={!applicable || v.plan!.readOnly}
                checked={v.selected.includes(item.recordId)}
                onChange={(e) => set('selected', e.currentTarget.checked ? [...v.selected, item.recordId] : v.selected.filter((x) => x !== item.recordId))}
                label={<Group gap="xs"><Badge size="sm" color={applicable ? 'nest' : 'orange'}>{td(`actions.${item.action}`)}</Badge><Badge size="sm" variant="outline">{item.record.type}</Badge><Text size="sm" className="rn-mono">{item.record.name}</Text></Group>}
                description={item.reason && td.has(`reasons.${item.reason}`) ? td(`reasons.${item.reason}`) : item.reason}
              />
            )
          })}
          {v.plan && <Alert color="gray">{t('neverOverwrites')}</Alert>}
        </Stack>
      ),
    },
  ]

  return (
    <WizardModal
      opened={opened}
      onClose={w.close}
      title={t('title')}
      steps={steps}
      active={w.active}
      onActiveChange={w.setActive}
      submitLabel={automatic ? t('apply') : t('openDomain')}
      submitIcon={automatic ? IconCloudUpload : IconExternalLink}
      canSubmit={automatic ? v.selected.length > 0 && !v.plan?.readOnly : true}
      onSubmit={() => {
        if (automatic) apply.mutate(undefined)
        else { w.close(); router.push(`/domains/${v.domainId}`) }
      }}
      submitting={apply.isPending}
      result={w.result && 'applied' in w.result && <Text size="sm">{t('applied', { count: w.result.applied.length })}</Text>}
    />
  )
}
