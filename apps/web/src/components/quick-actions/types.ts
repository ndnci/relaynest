export interface QuickActionProps {
  opened: boolean
  onClose: () => void
}

/** Local part of an email address (before the @). Kept permissive; the API validates the full address. */
export const LOCAL_PART = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
