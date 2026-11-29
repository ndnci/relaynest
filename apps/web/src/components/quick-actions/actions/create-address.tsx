'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Button, Group, NumberInput, Radio, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, TextInput } from '@mantine/core'
import { IconAt, IconInbox, IconKey, IconListCheck, IconMailForward, IconPlus, IconSend, IconWorldWww } from '@tabler/icons-react'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { MailboxSelect } from '@/components/mailbox-select'
import { ProviderSelect } from '@/components/provider-select'
import { SecretTable } from '@/components/secret-once'
import { StatusBadge } from '@/components/status-badge'
import { useApiMutation, useApiQuery } from '@/lib/hooks'
import { useSession } from '@/lib/session'
import { api } from '@/lib/api'
import type { Domain, Identity, SmtpCredential } from '@/lib/types'
import { LOCAL_PART, type QuickActionProps } from '../types'

const MODES = ['send_receive', 'send_only', 'receive_only'] as const

const INITIAL = {
  domainId: null as string | null,
  localPart: '',
  displayName: '',
  mode: 'send_receive' as (typeof MODES)[number],
  mailboxChoice: 'new' as 'new' | 'existing' | 'none',
  mailboxId: null as string | null,
  newMailbox: '',
  sendingProviderId: null as string | null,
  smtpEnabled: false,
  smtpType: 'gateway' as 'gateway' | 'native',
  smtpName: '',
  rateLimitPerHour: 500 as number | string,
}

interface Result { identity: Identity; smtp: { credential: SmtpCredential; password: string } | null; smtpError: string | null }

export function CreateAddressWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.createAddress')
  const tw = useTranslations('wizard')
  const ti = useTranslations('identities')
  const ts = useTranslations('smtp')
  const { can } = useSession()
  const w = useWizard<typeof INITIAL, Result>(INITIAL, onClose)
  const { values: v, set } = w
  const domains = useApiQuery<Domain[]>(['domains'], '/domains')
  const domain = domains.data?.find((d) => d.id === v.domainId)
  const address = domain && v.localPart ? `${v.localPart}@${domain.name}` : null
  const receives = v.mode !== 'send_only'
  const sends = v.mode !== 'receive_only'
  const newMailboxName = v.newMailbox.trim() || v.localPart

  const create = useApiMutation(
    async (): Promise<Result> => {
      const identity = await api<Identity>('/identities', {
        body: {
          address,
          mode: v.mode,
          displayName: v.displayName || null,
          mailboxId: receives && v.mailboxChoice === 'existing' ? v.mailboxId : null,
          createMailbox: receives && v.mailboxChoice === 'new' ? newMailboxName : null,
          sendingProviderId: sends ? v.sendingProviderId : null,
        },
      })
      if (!(sends && v.smtpEnabled)) return { identity, smtp: null, smtpError: null }
      try {
        const smtp = await api<{ credential: SmtpCredential; password: string }>('/smtp-credentials', {
          body: { identityId: identity.id, type: v.smtpType, name: v.smtpName, rateLimitPerHour: v.smtpType === 'gateway' ? Number(v.rateLimitPerHour) : undefined },
        })
        return { identity, smtp, smtpError: null }
      } catch (error) {
        return { identity, smtp: null, smtpError: error instanceof Error ? error.message : String(error) }
      }
    },
    { invalidate: [['identities'], ['mailboxes'], ['smtp']], onSuccess: w.setResult }
  )

  const steps: WizardStep[] = [
    {
      id: 'domain',
      icon: IconWorldWww,
      label: t('steps.domain'),
      description: t('descriptions.domain'),
      help: t('help.domain'),
      done: Boolean(domain),
      content:
        domains.data && domains.data.length === 0 ? (
          <Alert color="nest" icon={<IconWorldWww size={18} />} title={t('noDomainTitle')}>
            <Text size="sm" mb="sm">{t('noDomainText')}</Text>
            <Button component={Link} href="/domains/new" size="xs" leftSection={<IconPlus size={14} />} onClick={w.close}>{t('addDomain')}</Button>
          </Alert>
        ) : (
          <Stack>
            <Select
              label={t('domain')}
              placeholder={t('domainPlaceholder')}
              data={(domains.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
              value={v.domainId}
              onChange={(id) => set('domainId', id)}
              searchable
              leftSection={<IconWorldWww size={16} />}
            />
            {domain && (
              <Group gap="xs">
                <StatusBadge status={domain.status} />
                {domain.receivingEnabled ? <Badge color="teal">{t('receivingOn')}</Badge> : <Badge color="gray">{t('receivingOff')}</Badge>}
              </Group>
            )}
            {domain && domain.status !== 'verified' && <Alert color="yellow">{t('domainNotVerified')}</Alert>}
          </Stack>
        ),
    },
    {
      id: 'address',
      icon: IconAt,
      label: t('steps.address'),
      description: t('descriptions.address'),
      help: t('help.address'),
      done: LOCAL_PART.test(v.localPart),
      content: (
        <Stack>
          <TextInput
            label={ti('address')}
            placeholder="hello"
            value={v.localPart}
            onChange={(e) => set('localPart', e.currentTarget.value.trim().toLowerCase())}
            rightSection={<Text size="sm" c="dimmed" pr="sm">@{domain?.name ?? t('yourDomain')}</Text>}
            rightSectionWidth={Math.min(260, 24 + (domain?.name.length ?? 12) * 8)}
            error={v.localPart && !LOCAL_PART.test(v.localPart) ? t('invalidLocalPart') : undefined}
          />
          <TextInput label={ti('displayName')} placeholder={t('displayNamePlaceholder')} value={v.displayName} onChange={(e) => set('displayName', e.currentTarget.value)} />
          <Radio.Group label={ti('mode')} value={v.mode} onChange={(m) => set('mode', m as typeof v.mode)}>
            <SimpleGrid cols={{ base: 1, sm: 3 }} mt={6}>
              {MODES.map((m) => (
                <Radio.Card key={m} value={m} p="sm" radius="md" className="rn-card-interactive" data-selected={v.mode === m || undefined}>
                  <Group wrap="nowrap" align="flex-start" gap="sm">
                    <Radio.Indicator />
                    <Stack gap={2}>
                      <Text size="sm" fw={600}>{ti(`modes.${m}`)}</Text>
                      <Text size="xs" c="dimmed">{t(`modeHelp.${m}`)}</Text>
                    </Stack>
                  </Group>
                </Radio.Card>
              ))}
            </SimpleGrid>
          </Radio.Group>
        </Stack>
      ),
    },
    {
      id: 'mailbox',
      icon: IconInbox,
      label: t('steps.mailbox'),
      description: t('descriptions.mailbox'),
      help: t('help.mailbox'),
      optional: !receives,
      done: !receives || v.mailboxChoice === 'none' || (v.mailboxChoice === 'existing' && Boolean(v.mailboxId)) || (v.mailboxChoice === 'new' && newMailboxName.length > 0),
      content: !receives ? (
        <Alert color="gray">{t('mailboxNotNeeded')}</Alert>
      ) : (
        <Stack>
          <SegmentedControl
            value={v.mailboxChoice}
            onChange={(c) => set('mailboxChoice', c as typeof v.mailboxChoice)}
            data={[{ value: 'new', label: t('mailboxNew') }, { value: 'existing', label: t('mailboxExisting') }, { value: 'none', label: t('mailboxNone') }]}
          />
          {v.mailboxChoice === 'new' && <TextInput label={ti('newMailbox')} description={ti('newMailboxHint')} placeholder={v.localPart || 'support'} value={v.newMailbox} onChange={(e) => set('newMailbox', e.currentTarget.value)} />}
          {v.mailboxChoice === 'existing' && <MailboxSelect label={ti('mailbox')} value={v.mailboxId} onChange={(id) => set('mailboxId', id)} />}
          {v.mailboxChoice === 'none' && <Alert color="yellow">{t('mailboxNoneWarning')}</Alert>}
        </Stack>
      ),
    },
    {
      id: 'sending',
      icon: IconSend,
      label: t('steps.sending'),
      description: t('descriptions.sending'),
      help: t('help.sending'),
      optional: true,
      done: sends && Boolean(v.sendingProviderId),
      content: !sends ? (
        <Alert color="gray">{t('sendingNotNeeded')}</Alert>
      ) : (
        <ProviderSelect kind="email" capability="canSend" label={ti('sendingOverride')} description={ti('sendingOverrideHint')} value={v.sendingProviderId} onChange={(id) => set('sendingProviderId', id)} />
      ),
    },
    {
      id: 'smtp',
      icon: IconKey,
      label: t('steps.smtp'),
      description: t('descriptions.smtp'),
      help: t('help.smtp'),
      optional: true,
      done: sends && v.smtpEnabled && v.smtpName.trim().length > 0,
      content: !sends ? (
        <Alert color="gray">{t('sendingNotNeeded')}</Alert>
      ) : !can('smtp:manage') ? (
        <Alert color="gray">{t('smtpNoPermission')}</Alert>
      ) : (
        <Stack>
          <Switch label={t('smtpEnable')} description={t('smtpEnableHint')} checked={v.smtpEnabled} onChange={(e) => { set('smtpEnabled', e.currentTarget.checked); if (!v.smtpName) set('smtpName', t('smtpDefaultName')) }} />
          {v.smtpEnabled && (
            <>
              <TextInput label={ts('name')} placeholder={ts('namePlaceholder')} value={v.smtpName} onChange={(e) => set('smtpName', e.currentTarget.value)} />
              <Radio.Group label={ts('type')} value={v.smtpType} onChange={(x) => set('smtpType', x as typeof v.smtpType)}>
                <Stack gap="sm" mt={6}>
                  <Radio value="gateway" label={ts('gateway')} description={ts('gatewayHint')} />
                  <Radio value="native" label={ts('native')} description={ts('nativeHint')} />
                </Stack>
              </Radio.Group>
              {v.smtpType === 'gateway' && <NumberInput label={ts('rateLimit')} min={1} max={100000} value={v.rateLimitPerHour} onChange={(n) => set('rateLimitPerHour', n)} />}
            </>
          )}
        </Stack>
      ),
    },
    {
      id: 'review',
      icon: IconListCheck,
      label: t('steps.review'),
      description: t('descriptions.review'),
      help: t('help.review'),
      done: false,
      content: (
        <ReviewList
          onEdit={w.setActive}
          rows={[
            { label: ti('address'), value: address, step: address ? 1 : 0 },
            { label: ti('displayName'), value: v.displayName || null, step: 1 },
            { label: ti('mode'), value: ti(`modes.${v.mode}`), step: 1 },
            { label: ti('mailbox'), value: !receives ? tw('notNeeded') : v.mailboxChoice === 'new' ? t('reviewNewMailbox', { name: newMailboxName }) : v.mailboxChoice === 'existing' ? (v.mailboxId ? t('reviewExistingMailbox') : null) : t('mailboxNone'), step: 2 },
            { label: t('steps.sending'), value: v.sendingProviderId ? t('reviewSendingOverride') : t('reviewSendingDefault'), step: 3 },
            { label: t('steps.smtp'), value: v.smtpEnabled && sends ? `${v.smtpName} (${ts(v.smtpType)})` : tw('skipped'), step: 4 },
          ]}
        />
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
      submitLabel={t('submit')}
      submitIcon={IconMailForward}
      onSubmit={() => create.mutate(undefined)}
      submitting={create.isPending}
      locked={create.isPending}
      result={
        w.result && (
          <Stack>
            <Text size="sm">{t('created', { address: w.result.identity.address })}</Text>
            {w.result.smtp && (
              <>
                <Alert color="orange" icon={<IconKey size={18} />}>{ts('passwordOnce')}</Alert>
                <SecretTable
                  rows={[
                    { label: ts('host'), value: w.result.smtp.credential.endpoint.host ?? '' },
                    { label: ts('port'), value: String(w.result.smtp.credential.endpoint.port ?? '') },
                    { label: ts('security'), value: (w.result.smtp.credential.endpoint.security ?? '').toUpperCase() },
                    { label: ts('username'), value: w.result.smtp.credential.username },
                    { label: ts('password'), value: w.result.smtp.password, secret: true },
                  ]}
                />
              </>
            )}
            {w.result.smtpError && <Alert color="red" title={t('smtpFailed')}>{w.result.smtpError}</Alert>}
            <Group>
              <Button component={Link} href="/identities" variant="light" onClick={w.close}>{t('openIdentities')}</Button>
            </Group>
          </Stack>
        )
      }
    />
  )
}
