'use client'
import { modals } from '@mantine/modals'

export function confirmAction(opts: { title: string; message: string; confirm: string; cancel: string; danger?: boolean; onConfirm: () => void }) {
  modals.openConfirmModal({
    title: opts.title,
    children: opts.message,
    labels: { confirm: opts.confirm, cancel: opts.cancel },
    confirmProps: { color: opts.danger ? 'red' : undefined },
    onConfirm: opts.onConfirm,
  })
}
