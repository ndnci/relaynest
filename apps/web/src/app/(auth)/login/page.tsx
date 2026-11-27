'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Alert, Button, PasswordInput, Stack, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '@/lib/api'
import { AuthCard } from '@/components/auth-card'

export default function LoginPage() {
  const t = useTranslations('auth')
  const router = useRouter()
  const queryClient = useQueryClient()
  const schema = z.object({ email: z.string().email(t('emailInvalid')), password: z.string().min(1, t('passwordRequired')) })
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  useEffect(() => {
    api<{ needsSetup: boolean }>('/auth/status').then((s) => s.needsSetup && router.replace('/setup')).catch(() => undefined)
  }, [router])
  const login = useMutation({
    mutationFn: (values: z.infer<typeof schema>) => api('/auth/login', { body: values }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['session'] })
      router.replace('/overview')
    },
  })
  return (
    <AuthCard title={t('loginTitle')} subtitle={t('loginSubtitle')}>
      <form onSubmit={form.handleSubmit((v) => login.mutate(v))} noValidate>
        <Stack>
          {login.error && <Alert color="red">{login.error instanceof ApiError ? login.error.message : t('genericError')}</Alert>}
          <TextInput label={t('email')} type="email" autoComplete="email" {...form.register('email')} error={form.formState.errors.email?.message} />
          <PasswordInput label={t('password')} autoComplete="current-password" {...form.register('password')} error={form.formState.errors.password?.message} />
          <Button type="submit" loading={login.isPending}>{t('login')}</Button>
        </Stack>
      </form>
    </AuthCard>
  )
}
