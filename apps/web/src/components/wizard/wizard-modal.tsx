'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Alert, Badge, Box, Button, Group, Loader, Modal, ScrollArea, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconAlertTriangle, IconArrowLeft, IconArrowRight, IconCheck, IconCircleCheck, type Icon } from '@tabler/icons-react'

export interface WizardStep {
  id: string
  icon: Icon
  label: string
  description?: string
  /** Heading shown above the step content; defaults to the label. */
  title?: string
  help?: ReactNode
  /** Whether the step holds everything it needs. Drives the success state on the rail. */
  done: boolean
  /** Optional steps never block the final action. */
  optional?: boolean
  error?: boolean
  loading?: boolean
  content: ReactNode
}

export interface WizardModalProps {
  opened: boolean
  onClose: () => void
  title: ReactNode
  steps: WizardStep[]
  active: number
  onActiveChange: (index: number) => void
  submitLabel: string
  submitIcon?: Icon
  onSubmit: () => void
  submitting?: boolean
  /** Extra condition on top of "every required step is done". */
  canSubmit?: boolean
  /** Shown instead of the steps once the final action succeeded. */
  result?: ReactNode
  /** Prevents closing while an irreversible operation runs. */
  locked?: boolean
}

type StepState = 'done' | 'current' | 'error' | 'pending'

function StepBadge({ state, index, loading, size }: { state: StepState; index: number; loading?: boolean; size: number }) {
  if (loading) return <ThemeIcon size={size} radius="xl" variant="light"><Loader size={size / 2} /></ThemeIcon>
  if (state === 'done') return <ThemeIcon size={size} radius="xl" color="teal"><IconCheck size={size * 0.55} stroke={2.4} /></ThemeIcon>
  if (state === 'error') return <ThemeIcon size={size} radius="xl" color="red"><IconAlertTriangle size={size * 0.55} /></ThemeIcon>
  return (
    <ThemeIcon size={size} radius="xl" variant={state === 'current' ? 'outline' : 'default'} color={state === 'current' ? 'nest' : 'gray'}>
      <Text size="xs" fw={700} c={state === 'current' ? 'nest' : 'dimmed'}>{index + 1}</Text>
    </ThemeIcon>
  )
}

/**
 * Multi-step modal with a side rail. Every step can be opened at any time to read its content; a step
 * turns green as soon as it holds what it needs, independently of the order the user visits them in.
 * The final action stays disabled until every required step is done.
 */
export function WizardModal({ opened, onClose, title, steps, active, onActiveChange, submitLabel, submitIcon: SubmitIcon = IconCheck, onSubmit, submitting, canSubmit = true, result, locked }: WizardModalProps) {
  const t = useTranslations('wizard')
  const mobile = useMediaQuery('(max-width: 48em)')
  const heading = useRef<HTMLHeadingElement>(null)
  const current = steps[Math.min(active, steps.length - 1)]!
  const last = active === steps.length - 1
  const missing = steps.filter((s, i) => i !== steps.length - 1 && !s.optional && !s.done)
  const ready = missing.length === 0 && canSubmit

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [active])

  const stateOf = (step: WizardStep, index: number): StepState => {
    if (result) return 'done'
    if (step.error) return 'error'
    if (step.done && index !== active) return 'done'
    if (index === active) return 'current'
    return step.done ? 'done' : 'pending'
  }

  const rail = (
    <Box component="ol" aria-label={t('stepsLabel')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: mobile ? 'row' : 'column', gap: mobile ? 4 : 0, alignItems: mobile ? 'center' : 'stretch' }}>
      {steps.map((step, index) => {
        const state = stateOf(step, index)
        const isCurrent = index === active && !result
        return (
          <li key={step.id} style={{ display: 'flex', flexDirection: mobile ? 'row' : 'column', alignItems: mobile ? 'center' : 'stretch', flex: mobile ? 1 : undefined }}>
            <UnstyledButton
              onClick={() => !result && onActiveChange(index)}
              disabled={Boolean(result)}
              aria-current={isCurrent ? 'step' : undefined}
              aria-label={t('stepLabel', { step: index + 1, title: step.label })}
              className="rn-row-interactive"
              data-selected={isCurrent || undefined}
              p={6}
              style={{ borderRadius: 'var(--mantine-radius-md)', cursor: result ? 'default' : 'pointer' }}
            >
              <Group gap="sm" wrap="nowrap" align="flex-start">
                <StepBadge state={state} index={index} loading={step.loading} size={30} />
                {!mobile && (
                  <Stack gap={0} className="min-w-0" pt={2}>
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm" fw={isCurrent ? 700 : 600} c={state === 'error' ? 'red' : undefined}>{step.label}</Text>
                      {step.optional && <Badge size="xs" variant="outline" color="gray">{t('optional')}</Badge>}
                    </Group>
                    {step.description && <Text size="xs" c="dimmed" lineClamp={2}>{step.description}</Text>}
                  </Stack>
                )}
              </Group>
            </UnstyledButton>
            {index < steps.length - 1 && (
              <Box
                aria-hidden
                style={
                  mobile
                    ? { flex: 1, height: 2, minWidth: 6, background: state === 'done' ? 'var(--mantine-color-teal-5)' : 'var(--mantine-color-default-border)' }
                    : { width: 2, height: 14, marginLeft: 20, background: state === 'done' ? 'var(--mantine-color-teal-5)' : 'var(--mantine-color-default-border)' }
                }
              />
            )}
          </li>
        )
      })}
    </Box>
  )

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={<Text fw={700}>{title}</Text>}
      size={1040}
      fullScreen={mobile}
      closeOnClickOutside={false}
      closeOnEscape={!locked}
      withCloseButton={!locked}
      padding="lg"
    >
      <Box style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : '230px minmax(0, 1fr)', gap: mobile ? 'var(--mantine-spacing-md)' : 'var(--mantine-spacing-xl)' }}>
        <Box style={mobile ? { paddingBottom: 'var(--mantine-spacing-sm)', borderBottom: '1px solid var(--mantine-color-default-border)' } : { paddingRight: 'var(--mantine-spacing-md)', borderRight: '1px solid var(--mantine-color-default-border)' }}>
          {rail}
          {!mobile && !result && <Text size="xs" c="dimmed" mt="lg">{t('navigationHelp')}</Text>}
        </Box>
        <Stack gap="md" className="min-w-0" mih={mobile ? undefined : 420}>
          {result ? (
            <Stack gap="md">
              <Group gap="sm"><ThemeIcon color="teal" size={36} radius="xl"><IconCircleCheck size={22} /></ThemeIcon><Title order={3}>{t('completed')}</Title></Group>
              {result}
              <Group justify="flex-end" mt="auto"><Button onClick={onClose}>{t('close')}</Button></Group>
            </Stack>
          ) : (
            <>
              <Group justify="space-between">
                <Text size="xs" c="dimmed" fw={700} tt="uppercase">{t('stepCount', { current: active + 1, total: steps.length })}</Text>
                {current.done && !last && <Badge color="teal" leftSection={<IconCheck size={12} />}>{t('stepDone')}</Badge>}
              </Group>
              <Group gap="sm" wrap="nowrap">
                <ThemeIcon variant="light" size={34} radius="md"><current.icon size={20} /></ThemeIcon>
                <Title order={3} ref={heading} tabIndex={-1} style={{ outline: 'none' }}>{current.title ?? current.label}</Title>
              </Group>
              {current.help && <Text size="sm" c="dimmed">{current.help}</Text>}
              <ScrollArea.Autosize mah={mobile ? undefined : '60vh'} offsetScrollbars type="auto">
                <Stack gap="md" pb={4}>{current.content}</Stack>
              </ScrollArea.Autosize>
              {last && missing.length > 0 && (
                <Alert color="orange" icon={<IconAlertTriangle size={18} />} title={t('missingTitle')}>
                  <Text size="sm" mb="xs">{t('missingText')}</Text>
                  <Group gap="xs">
                    {missing.map((s) => (
                      <Button key={s.id} size="xs" variant="light" color="orange" leftSection={<s.icon size={14} />} onClick={() => onActiveChange(steps.indexOf(s))}>{t('goTo', { step: s.label })}</Button>
                    ))}
                  </Group>
                </Alert>
              )}
              <Group justify="space-between" mt="auto" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
                <Button variant="default" leftSection={<IconArrowLeft size={16} />} disabled={active === 0 || submitting} onClick={() => onActiveChange(active - 1)}>{t('back')}</Button>
                {last ? (
                  <Button leftSection={<SubmitIcon size={16} />} disabled={!ready} loading={submitting} onClick={onSubmit}>{submitLabel}</Button>
                ) : (
                  <Button rightSection={<IconArrowRight size={16} />} onClick={() => onActiveChange(active + 1)}>{current.optional && !current.done ? t('skip') : t('next')}</Button>
                )}
              </Group>
            </>
          )}
        </Stack>
      </Box>
    </Modal>
  )
}
