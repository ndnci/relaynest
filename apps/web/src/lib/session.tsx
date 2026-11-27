'use client'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Scope } from '@relaynest/shared'
import { api, ApiError, getWorkspaceId, setWorkspaceId } from './api'
import type { Session, SessionWorkspace } from './types'

interface SessionContextValue {
  session: Session | null
  workspace: SessionWorkspace | null
  loading: boolean
  switchWorkspace(id: string): void
  can(scope: Scope): boolean
  refresh(): Promise<unknown>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [workspaceId, setWs] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      try {
        return await api<Session>('/auth/me')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    staleTime: 60_000,
  })
  const session = query.data ?? null

  useEffect(() => {
    if (!session) return
    const stored = getWorkspaceId()
    const valid = session.workspaces.find((w) => w.id === stored) ?? session.workspaces[0]
    if (valid) {
      setWorkspaceId(valid.id)
      setWs(valid.id)
    }
  }, [session])

  const value = useMemo<SessionContextValue>(() => {
    const workspace = session?.workspaces.find((w) => w.id === workspaceId) ?? null
    return {
      session,
      workspace,
      loading: query.isLoading || (Boolean(session) && !workspace && session!.workspaces.length > 0),
      switchWorkspace(id) {
        setWorkspaceId(id)
        setWs(id)
        void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      },
      can(scope) {
        return Boolean(workspace?.scopes.includes(scope))
      },
      refresh: () => query.refetch(),
    }
  }, [session, workspaceId, query, queryClient])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used within SessionProvider')
  return ctx
}
