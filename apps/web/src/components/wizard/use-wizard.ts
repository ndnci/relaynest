'use client'
import { useCallback, useState } from 'react'

/** Holds a wizard's values, current step and final result; everything resets when the wizard closes. */
export function useWizard<TValues, TResult = unknown>(initial: TValues, onClose: () => void) {
  const [active, setActive] = useState(0)
  const [values, setValues] = useState<TValues>(initial)
  const [result, setResult] = useState<TResult | null>(null)
  const set = useCallback(<K extends keyof TValues>(key: K, value: TValues[K]) => setValues((v) => ({ ...v, [key]: value })), [])
  const patch = useCallback((partial: Partial<TValues>) => setValues((v) => ({ ...v, ...partial })), [])
  const close = useCallback(() => {
    onClose()
    // Reset after the closing animation so the content does not flash.
    setTimeout(() => {
      setActive(0)
      setValues(initial)
      setResult(null)
    }, 250)
  }, [initial, onClose])
  return { active, setActive, values, set, patch, result, setResult, close }
}
