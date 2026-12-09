'use client'
import { useState, type ReactNode } from 'react'
import { DirectionProvider, MantineProvider } from '@mantine/core'
import { Notifications } from '@mantine/notifications'
import { ModalsProvider } from '@mantine/modals'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { theme } from '@/lib/theme'
import { SessionProvider } from '@/lib/session'
import { ApiError } from '@/lib/api'
import { useDayjsLocale } from '@/lib/dayjs-locale'

export function Providers({ children, locale, dir }: { children: ReactNode; locale: string; dir: 'ltr' | 'rtl' }) {
  useDayjsLocale(locale)
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
            refetchOnWindowFocus: false,
            staleTime: 15_000,
          },
        },
      })
  )
  return (
    <QueryClientProvider client={client}>
      <DirectionProvider initialDirection={dir} detectDirection={false}>
        <MantineProvider theme={theme} defaultColorScheme="auto">
        <ModalsProvider>
          <Notifications position="top-right" />
          <SessionProvider>{children}</SessionProvider>
        </ModalsProvider>
        </MantineProvider>
      </DirectionProvider>
    </QueryClientProvider>
  )
}
