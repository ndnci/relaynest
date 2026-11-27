'use client'
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { notifications } from '@mantine/notifications'
import { useTranslations } from 'next-intl'
import { api, ApiError, type RequestOptions } from './api'
import { useSession } from './session'

/** GET helper bound to the current workspace. */
export function useApiQuery<T>(key: QueryKey, path: string | null, options: RequestOptions & { refetchInterval?: number } = {}) {
  const { workspace } = useSession()
  return useQuery({
    queryKey: [workspace?.id, ...key],
    queryFn: () => api<T>(path!, options),
    enabled: Boolean(workspace && path),
    refetchInterval: options.refetchInterval,
  })
}

/** Mutation helper with success/error notifications and cache invalidation. */
export function useApiMutation<TVars, TResult = unknown>(
  fn: (vars: TVars) => Promise<TResult>,
  opts: { invalidate?: QueryKey[]; success?: string; onSuccess?: (result: TResult, vars: TVars) => void; silentError?: boolean } = {}
) {
  const queryClient = useQueryClient()
  const { workspace } = useSession()
  const t = useTranslations('common')
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, vars) => {
      for (const key of opts.invalidate ?? []) await queryClient.invalidateQueries({ queryKey: [workspace?.id, ...key] })
      if (opts.success) notifications.show({ color: 'teal', message: opts.success })
      opts.onSuccess?.(result, vars)
    },
    onError: (error) => {
      if (opts.silentError) return
      notifications.show({ color: 'red', title: t('error'), message: error instanceof ApiError ? error.message : String(error) })
    },
  })
}
