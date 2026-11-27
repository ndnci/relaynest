'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Button, Card, Checkbox, Group, Loader, Radio, Stack, Stepper, Switch, Text, TextInput, Title } from '@mantine/core'
import { IconRefresh, IconSearch, IconAlertOctagon } from '@tabler/icons-react'
import { PageHeader } from '@/components/page-header'
import { DiagnosticsReport } from '@/components/diagnostics-report'
import { ProviderSelect } from '@/components/provider-select'
import { useApiMutation } from '@/lib/hooks'
import { api, ApiError } from '@/lib/api'
import type { Diagnostics, Domain, SubdomainSuggestion } from '@/lib/types'

interface DiagnoseResult {
  diagnostics: Diagnostics
  suggestions: SubdomainSuggestion[]
}

export default function NewDomainPage() {
  const t = useTranslations('domains')
  const tc = useTranslations('common')
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [result, setResult] = useState<DiagnoseResult | null>(null)
  const [suggestions, setSuggestions] = useState<SubdomainSuggestion[]>([])
  const [emailProviderId, setEmailProviderId] = useState<string | null>(null)
  const [receivingEnabled, setReceivingEnabled] = useState(true)
  const [receivingProviderId, setReceivingProviderId] = useState<string | null>(null)
  const [dnsProviderId, setDnsProviderId] = useState<string | null>(null)
  const [mailFrom, setMailFrom] = useState('')
  const [acknowledge, setAcknowledge] = useState(false)

  const diagnose = useApiMutation((domain: string) => api<DiagnoseResult>('/domains/diagnose', { body: { name: domain } }), {
    onSuccess: (r) => {
      setResult(r)
      setSuggestions(r.suggestions)
      setName(r.diagnostics.domain)
      setAcknowledge(false)
    },
  })
  const regenerate = useApiMutation(() => api<SubdomainSuggestion[]>('/domains/suggest-subdomains', { body: { name: result?.diagnostics.nameserverZone && result.diagnostics.isSubdomain ? result.diagnostics.nameserverZone : name, count: 3 } }), { onSuccess: setSuggestions })
  const create = useApiMutation(
    () => api<Domain>('/domains', { body: { name, emailProviderId, receivingEnabled, receivingProviderId: receivingEnabled ? receivingProviderId ?? emailProviderId : null, dnsProviderId, mailFromSubdomain: mailFrom || null, acknowledgeExistingMx: acknowledge } }),
    { invalidate: [['domains']], success: t('created'), onSuccess: (d) => router.push(`/domains/${d.id}`), silentError: true }
  )
  const existingMx = Boolean(result?.diagnostics.hasExistingMailService)
  const createError = create.error instanceof ApiError ? create.error.message : null

  return (
    <>
      <PageHeader title={t('addTitle')} description={t('addDescription')} />
      <Stepper active={step} onStepClick={(s) => s < step && setStep(s)} allowNextStepsSelect={false}>
        <Stepper.Step label={t('stepDiagnose')} description={t('stepDiagnoseHint')}>
          <Stack mt="md">
            <Card>
              <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) diagnose.mutate(name.trim()) }}>
                <Group align="flex-end">
                  <TextInput className="flex-1" label={t('domainName')} description={t('domainNameHint')} placeholder="example.com" value={name} onChange={(e) => setName(e.currentTarget.value)} required />
                  <Button type="submit" leftSection={<IconSearch size={16} />} loading={diagnose.isPending}>{t('diagnose')}</Button>
                </Group>
              </form>
            </Card>
            {diagnose.isPending && <Group><Loader size="sm" /><Text size="sm">{t('diagnosing')}</Text></Group>}
            {result && (
              <>
                <DiagnosticsReport diagnostics={result.diagnostics} />
                {suggestions.length > 0 && (
                  <Card>
                    <Group justify="space-between" mb="xs">
                      <Title order={5}>{t('suggestionsTitle')}</Title>
                      <Button size="xs" variant="light" leftSection={<IconRefresh size={14} />} loading={regenerate.isPending} onClick={() => regenerate.mutate(undefined)}>{t('regenerate')}</Button>
                    </Group>
                    <Text size="sm" c="dimmed" mb="sm">{t('suggestionsText')}</Text>
                    <Radio.Group value={name} onChange={(v) => { setName(v); diagnose.mutate(v) }}>
                      <Stack gap="xs">
                        {suggestions.map((s) => (
                          <Radio key={s.fqdn} value={s.fqdn} disabled={!s.available} label={<Group gap={8}><Text className="rn-mono">{s.fqdn}</Text>{s.available ? <Badge color="teal">{t('available')}</Badge> : <Badge color="orange">{t('inUse')}</Badge>}</Group>} />
                        ))}
                      </Stack>
                    </Radio.Group>
                  </Card>
                )}
                <Group justify="flex-end">
                  <Button onClick={() => setStep(1)}>{tc('next')}</Button>
                </Group>
              </>
            )}
          </Stack>
        </Stepper.Step>
        <Stepper.Step label={t('stepProviders')} description={t('stepProvidersHint')}>
          <Stack mt="md" maw={720}>
            <Card>
              <Stack>
                <Text fw={600} className="rn-mono">{name}</Text>
                <ProviderSelect kind="email" capability="canSend" label={t('sendingProvider')} description={t('sendingProviderHint')} value={emailProviderId} onChange={setEmailProviderId} />
                <TextInput label={t('mailFrom')} description={t('mailFromHint', { domain: name })} placeholder="bounce" value={mailFrom} onChange={(e) => setMailFrom(e.currentTarget.value)} />
                <Switch label={t('enableReceiving')} description={t('enableReceivingHint')} checked={receivingEnabled} onChange={(e) => setReceivingEnabled(e.currentTarget.checked)} />
                {receivingEnabled && <ProviderSelect kind="email" capability="canReceive" label={t('receivingProvider')} description={t('receivingProviderHint')} value={receivingProviderId} onChange={setReceivingProviderId} />}
                <ProviderSelect kind="dns" label={t('dnsProvider')} description={t('dnsProviderHint')} value={dnsProviderId} onChange={setDnsProviderId} />
              </Stack>
            </Card>
            {receivingEnabled && existingMx && (
              <Alert color="red" icon={<IconAlertOctagon size={18} />} title={t('existingMxTitle')}>
                <Text size="sm" mb="sm">{t('existingMxText')}</Text>
                <Checkbox checked={acknowledge} onChange={(e) => setAcknowledge(e.currentTarget.checked)} label={t('acknowledgeMx')} />
              </Alert>
            )}
            {createError && <Alert color="red">{createError}</Alert>}
            <Text size="sm" c="dimmed">{t('noAutoDns')}</Text>
            <Group justify="space-between">
              <Button variant="default" onClick={() => setStep(0)}>{tc('back')}</Button>
              <Button onClick={() => create.mutate(undefined)} loading={create.isPending} disabled={receivingEnabled && existingMx && !acknowledge}>{t('createDomain')}</Button>
            </Group>
          </Stack>
        </Stepper.Step>
      </Stepper>
    </>
  )
}
