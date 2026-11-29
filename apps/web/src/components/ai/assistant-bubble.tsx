'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Indicator, Paper, Tooltip, UnstyledButton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconSparkles, IconX } from '@tabler/icons-react'
import { AssistantPanel } from './assistant-panel'
import { AiSetupWizard } from './ai-setup-wizard'
import { useApiQuery } from '@/lib/hooks'
import type { AiStatus } from '@/lib/types'

const SIZE = 52
const MARGIN = 20
const STORAGE_KEY = 'relaynest.assistant.position'
const PANEL_WIDTH = 420

interface Position {
  side: 'left' | 'right'
  /** Distance from the bottom of the viewport. */
  bottom: number
}

function readPosition(): Position {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Position
      if ((p.side === 'left' || p.side === 'right') && typeof p.bottom === 'number') return p
    }
  } catch {
    // Storage unavailable: use the default corner.
  }
  return { side: 'right', bottom: MARGIN }
}

/**
 * Floating assistant button. Drag it anywhere: on release it snaps to the nearest side and keeps
 * its height, and the position is remembered in this browser. A click opens the chat panel.
 */
export function AssistantBubble() {
  const t = useTranslations('assistant')
  const mobile = useMediaQuery('(max-width: 48em)')
  const [opened, setOpened] = useState(false)
  const [setup, setSetup] = useState(false)
  // The app shell only renders on the client (after the session loads), so storage is available here.
  const [position, setPosition] = useState<Position>(() => (typeof window === 'undefined' ? { side: 'right', bottom: MARGIN } : readPosition()))
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const status = useApiQuery<AiStatus>(['ai-status'], '/ai/status')

  useEffect(() => {
    const open = () => setOpened(true)
    window.addEventListener('relaynest:open-assistant', open)
    return () => window.removeEventListener('relaynest:open-assistant', open)
  }, [])

  const clampBottom = (bottom: number) => Math.min(Math.max(bottom, MARGIN), window.innerHeight - SIZE - MARGIN - 56)

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const s = start.current
    if (!s) return
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return
    s.moved = true
    setDrag({ x: e.clientX - SIZE / 2, y: e.clientY - SIZE / 2 })
  }
  const onPointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const s = start.current
    start.current = null
    if (!s) return
    if (!s.moved) {
      setOpened((o) => !o)
      return
    }
    const next: Position = { side: e.clientX < window.innerWidth / 2 ? 'left' : 'right', bottom: clampBottom(window.innerHeight - e.clientY - SIZE / 2) }
    setDrag(null)
    setPosition(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Not persisted; the position still applies for this page view.
    }
  }, [])

  const bubbleStyle: React.CSSProperties = drag
    ? { left: drag.x, top: drag.y, transition: 'none' }
    : { [position.side]: MARGIN, bottom: position.bottom, transition: 'left 180ms ease, right 180ms ease, bottom 180ms ease' }

  const panelStyle: React.CSSProperties = mobile
    ? { inset: 0, width: '100vw', height: '100dvh', borderRadius: 0 }
    : {
        [position.side]: MARGIN,
        width: PANEL_WIDTH,
        height: 'min(640px, calc(100vh - 120px))',
        // Open above the bubble, or below it when the bubble sits high on the screen.
        ...(position.bottom + SIZE + 660 > (typeof window === 'undefined' ? 900 : window.innerHeight) ? { top: 72 } : { bottom: position.bottom + SIZE + 12 }),
      }

  const needsSetup = status.data && status.data.state !== 'ready'
  return (
    <>
      <AiSetupWizard opened={setup} onClose={() => setSetup(false)} />
      {opened && (
        <Paper shadow="xl" withBorder style={{ position: 'fixed', zIndex: 300, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...panelStyle }} role="dialog" aria-label={t('title')}>
          <AssistantPanel status={status.data} onClose={() => setOpened(false)} onSetup={() => { setOpened(false); setSetup(true) }} />
        </Paper>
      )}
      {!(mobile && opened) && (
        <Tooltip label={opened ? t('closeBubble') : t('openBubble')} position={position.side === 'right' ? 'left' : 'right'} disabled={Boolean(drag)}>
          <UnstyledButton
            aria-label={opened ? t('closeBubble') : t('openBubble')}
            aria-expanded={opened}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setOpened((o) => !o)
              }
            }}
            className="rn-assistant-bubble"
            data-dragging={drag ? true : undefined}
            style={{ position: 'fixed', zIndex: 301, width: SIZE, height: SIZE, ...bubbleStyle }}
          >
            <Indicator disabled={!needsSetup || opened} color="orange" size={12} offset={6} processing>
              {opened ? <IconX size={24} /> : <IconSparkles size={24} />}
            </Indicator>
          </UnstyledButton>
        </Tooltip>
      )}
    </>
  )
}
