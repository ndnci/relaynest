'use client'
import { useTranslations } from 'next-intl'
import { Alert, Group, Radio, Stack, Text, TextInput } from '@mantine/core'
import { IconListCheck, IconShieldCheck, IconUser, IconUserPlus } from '@tabler/icons-react'
import { WORKSPACE_ROLES } from '@relaynest/shared'
import { WizardModal, type WizardStep } from '@/components/wizard/wizard-modal'
import { ReviewList } from '@/components/wizard/review-list'
import { useWizard } from '@/components/wizard/use-wizard'
import { SecretTable } from '@/components/secret-once'
import { useApiMutation } from '@/lib/hooks'
import { api } from '@/lib/api'
import { EMAIL, type QuickActionProps } from '../types'

const INITIAL = { email: '', fullName: '', role: 'operator' }

export function AddMemberWizard({ opened, onClose }: QuickActionProps) {
  const t = useTranslations('quickActions.addMember')
  const ts = useTranslations('settings')
  const w = useWizard<typeof INITIAL, { email: string; temporaryPassword?: string }>(INITIAL, onClose)
  const { values: v, set } = w
  const add = useApiMutation(() => api<{ email: string; temporaryPassword?: string }>('/workspace/members', { body: { email: v.email, fullName: v.fullName || undefined, role: v.role } }), { invalidate: [['members']], onSuccess: w.setResult })
  const roles = WORKSPACE_ROLES.filter((r) => r !== 'owner')
  const steps: WizardStep[] = [
    {
      id: 'person',
      icon: IconUser,
      label: t('steps.person'),
      description: v.email || t('descriptions.person'),
      help: t('help.person'),
      done: EMAIL.test(v.email),
      content: (
        <Stack>
          <TextInput label={ts('email')} type="email" value={v.email} onChange={(e) => set('email', e.currentTarget.value.trim())} error={v.email && !EMAIL.test(v.email) ? t('invalidEmail') : undefined} />
          <TextInput label={ts('fullName')} value={v.fullName} onChange={(e) => set('fullName', e.currentTarget.value)} />
        </Stack>
      ),
    },
    {
      id: 'role',
      icon: IconShieldCheck,
      label: t('steps.role'),
      description: ts(`roles.${v.role}`),
      help: t('help.role'),
      done: Boolean(v.role),
      content: (
        <Radio.Group value={v.role} onChange={(r) => set('role', r)}>
          <Stack gap="sm">
            {roles.map((r) => (
              <Radio.Card key={r} value={r} p="sm" radius="md" className="rn-card-interactive" data-selected={v.role === r || undefined}>
                <Group wrap="nowrap" align="flex-start" gap="sm">
                  <Radio.Indicator />
                  <Stack gap={2}>
                    <Text size="sm" fw={600}>{ts(`roles.${r}`)}</Text>
                    <Text size="xs" c="dimmed">{t(`roleHelp.${r}`)}</Text>
                  </Stack>
                </Group>
              </Radio.Card>
            ))}
          </Stack>
        </Radio.Group>
      ),
    },
    {
      id: 'review',
      icon: IconListCheck,
      label: t('steps.review'),
      description: t('descriptions.review'),
      done: false,
      content: (
        <ReviewList onEdit={w.setActive} rows={[{ label: ts('email'), value: v.email || null, step: 0 }, { label: ts('fullName'), value: v.fullName || null, step: 0 }, { label: ts('role'), value: ts(`roles.${v.role}`), step: 1 }]} />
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
      submitIcon={IconUserPlus}
      onSubmit={() => add.mutate(undefined)}
      submitting={add.isPending}
      result={w.result && (
        <Stack>
          <Text size="sm">{t('added', { email: w.result.email })}</Text>
          {w.result.temporaryPassword && (
            <>
              <Alert color="orange">{ts('tempPasswordOnce')}</Alert>
              <SecretTable rows={[{ label: ts('email'), value: w.result.email }, { label: ts('tempPassword'), value: w.result.temporaryPassword, secret: true }]} />
            </>
          )}
        </Stack>
      )}
    />
  )
}
