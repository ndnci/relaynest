'use client'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert, Button, PasswordInput, Stack, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '@/lib/api'
import { AuthCard } from '@/components/auth-card'

export default function SetupPage() {
  const t = useTranslations('auth')
  const router = useRouter()
  const queryClient = useQueryClient()
  const schema = z
    .object({
      fullName: z.string().max(120).optional(),
      email: z.string().email(t('emailInvalid')),
      password: z.string().min(12, t('passwordLength')),
      confirm: z.string(),
      workspaceName: z.string().min(2, t('workspaceRequired')).max(120),
    })
    .refine((v) => v.password === v.confirm, { path: ['confirm'], message: t('passwordMismatch') })
  type Values = z.infer<typeof schema>
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', confirm: '', workspaceName: '', fullName: '' } })
  const signup = useMutation({
    mutationFn: (v: Values) => api('/auth/signup', { body: { email: v.email, password: v.password, fullName: v.fullName || undefined, workspaceName: v.workspaceName } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['session'] })
      router.replace('/overview')
    },
  })
  const e = form.formState.errors
  return (
    <AuthCard title={t('setupTitle')} subtitle={t('setupSubtitle')}>
      <form onSubmit={form.handleSubmit((v) => signup.mutate(v))} noValidate>
        <Stack>
          {signup.error && <Alert color="red">{signup.error instanceof ApiError ? signup.error.message : t('genericError')}</Alert>}
          <TextInput label={t('workspaceName')} placeholder={t('workspacePlaceholder')} {...form.register('workspaceName')} error={e.workspaceName?.message} />
          <TextInput label={t('fullName')} autoComplete="name" {...form.register('fullName')} />
          <TextInput label={t('email')} type="email" autoComplete="email" {...form.register('email')} error={e.email?.message} />
          <PasswordInput label={t('password')} description={t('passwordHint')} autoComplete="new-password" {...form.register('password')} error={e.password?.message} />
          <PasswordInput label={t('confirmPassword')} autoComplete="new-password" {...form.register('confirm')} error={e.confirm?.message} />
          <Button type="submit" loading={signup.isPending}>{t('createAccount')}</Button>
        </Stack>
      </form>
    </AuthCard>
  )
}
