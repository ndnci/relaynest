/** Structured object-storage layout shared by every storage backend. */
export function rawMessageKey(workspaceId: string, direction: 'inbound' | 'outbound', messageId: string, at = new Date()): string {
  const y = at.getUTCFullYear()
  const m = String(at.getUTCMonth() + 1).padStart(2, '0')
  const d = String(at.getUTCDate()).padStart(2, '0')
  return `workspaces/${workspaceId}/messages/${direction}/${y}/${m}/${d}/${messageId}.eml`
}

export function attachmentKey(workspaceId: string, messageId: string, attachmentId: string): string {
  return `workspaces/${workspaceId}/attachments/${messageId}/${attachmentId}`
}

export function incomingEventPayloadKey(workspaceId: string, eventId: string): string {
  return `workspaces/${workspaceId}/incoming-events/${eventId}.bin`
}
