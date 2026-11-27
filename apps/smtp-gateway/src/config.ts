/** SMTP gateway configuration from environment variables. */
function int(name: string, fallback: number) {
  const value = process.env[name]
  return value ? Number.parseInt(value, 10) : fallback
}

export const config = {
  apiUrl: (process.env.API_INTERNAL_URL ?? 'http://localhost:3333').replace(/\/$/, ''),
  internalToken: process.env.INTERNAL_API_TOKEN ?? '',
  hostname: process.env.SMTP_HOSTNAME ?? 'localhost',
  submissionPort: int('SMTP_SUBMISSION_PORT', 587),
  tlsPort: int('SMTP_TLS_PORT', 465),
  healthPort: int('SMTP_HEALTH_PORT', 8025),
  tlsKeyPath: process.env.SMTP_TLS_KEY_PATH,
  tlsCertPath: process.env.SMTP_TLS_CERT_PATH,
  /** Allow AUTH before STARTTLS. Only for local development. */
  allowInsecureAuth: process.env.SMTP_ALLOW_INSECURE_AUTH === 'true',
  maxMessageBytes: int('MAX_MESSAGE_BYTES', 25 * 1024 * 1024),
  maxRecipients: int('SMTP_MAX_RECIPIENTS', 100),
  maxConnectionsPerIp: int('SMTP_MAX_CONNECTIONS_PER_IP', 20),
  maxAuthFailuresPerIp: int('SMTP_MAX_AUTH_FAILURES_PER_IP', 10),
  authFailureWindowMs: int('SMTP_AUTH_FAILURE_WINDOW_MS', 15 * 60 * 1000),
  socketTimeoutMs: int('SMTP_SOCKET_TIMEOUT_MS', 120_000),
}
