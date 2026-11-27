import { readFileSync } from 'node:fs'
import { SMTPServer, type SMTPServerOptions, type SMTPServerSession } from 'smtp-server'
import { normalizeEmail, type SmtpAuthResult } from '@relaynest/shared'
import { config } from './config.js'
import { ApiUnavailableError, SubmissionRejectedError, authenticate, submit } from './api-client.js'
import { SlidingWindow } from './rate-limit.js'

export const metrics = { connections: 0, authSuccess: 0, authFailure: 0, accepted: 0, rejected: 0, tempFailures: 0, startedAt: new Date().toISOString() }

const authFailures = new SlidingWindow(config.authFailureWindowMs)
const sentPerCredential = new SlidingWindow(60 * 60 * 1000)
const openConnections = new Map<string, number>()

type Session = SMTPServerSession
const userOf = (session: Session) => session.user as SmtpAuthResult | undefined

function smtpError(message: string, responseCode: number) {
  return Object.assign(new Error(message), { responseCode })
}

export interface GatewayDeps {
  authenticate: typeof authenticate
  submit: typeof submit
}

/**
 * SMTP submission server. Every transaction requires AUTH; the sender must be
 * one of the authenticated credential's allowed addresses, so the gateway can
 * never act as an open relay. Messages are handed to the API, which applies
 * the same authorization rules before queueing.
 */
export function createSmtpServer(secure: boolean, deps: GatewayDeps = { authenticate, submit }): SMTPServer {
  const tls: Partial<SMTPServerOptions> = config.tlsKeyPath && config.tlsCertPath ? { key: readFileSync(config.tlsKeyPath), cert: readFileSync(config.tlsCertPath) } : {}
  const server = new SMTPServer({
    ...tls,
    secure,
    name: config.hostname,
    banner: 'Relaynest SMTP gateway',
    authMethods: ['PLAIN', 'LOGIN'],
    authOptional: false,
    allowInsecureAuth: config.allowInsecureAuth,
    size: config.maxMessageBytes,
    disabledCommands: [],
    socketTimeout: config.socketTimeoutMs,
    closeTimeout: 30_000,
    logger: false,
    onConnect(session, callback) {
      const ip = session.remoteAddress
      metrics.connections++
      const open = (openConnections.get(ip) ?? 0) + 1
      if (open > config.maxConnectionsPerIp) return callback(smtpError('Too many connections from your address', 421))
      if (authFailures.count(ip) >= config.maxAuthFailuresPerIp) return callback(smtpError('Too many failed logins, try later', 421))
      openConnections.set(ip, open)
      callback()
    },
    onClose(session) {
      const ip = session.remoteAddress
      const open = (openConnections.get(ip) ?? 1) - 1
      if (open <= 0) openConnections.delete(ip)
      else openConnections.set(ip, open)
    },
    onAuth(auth, session, callback) {
      const ip = session.remoteAddress
      if (authFailures.count(ip) >= config.maxAuthFailuresPerIp) return callback(smtpError('Too many failed logins', 421))
      deps
        .authenticate(auth.username ?? '', auth.password ?? '', ip)
        .then((result) => {
          if (!result) {
            metrics.authFailure++
            authFailures.hit(ip)
            return callback(smtpError('Authentication failed', 535))
          }
          metrics.authSuccess++
          callback(null, { user: result })
        })
        .catch(() => callback(smtpError('Authentication service unavailable', 454)))
    },
    onMailFrom(address, session: Session, callback) {
      const user = userOf(session)
      if (!user) return callback(smtpError('Authentication required', 530))
      const from = normalizeEmail(address.address)
      if (!from || !user.allowedSenders.map((s: string) => s.toLowerCase()).includes(from)) {
        metrics.rejected++
        return callback(smtpError(`Sender <${address.address}> is not allowed for this account`, 553))
      }
      if (user.rateLimitPerHour > 0 && sentPerCredential.count(user.credentialId) >= user.rateLimitPerHour) {
        return callback(smtpError('Hourly sending limit reached', 451))
      }
      const declared = Number(address.args && (address.args as Record<string, string>).SIZE)
      if (declared && declared > Math.min(config.maxMessageBytes, user.maxMessageBytes)) return callback(smtpError('Message too large', 552))
      callback()
    },
    onRcptTo(address, session: Session, callback) {
      if (!userOf(session)) return callback(smtpError('Authentication required', 530))
      if (session.envelope.rcptTo.length >= config.maxRecipients) return callback(smtpError('Too many recipients', 452))
      if (!normalizeEmail(address.address)) return callback(smtpError('Invalid recipient', 553))
      callback()
    },
    onData(stream, session: Session, callback) {
      const user = userOf(session)
      const chunks: Buffer[] = []
      let size = 0
      stream.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size <= config.maxMessageBytes) chunks.push(chunk)
      })
      stream.on('error', (error) => callback(error))
      stream.on('end', () => {
        if (!user) return callback(smtpError('Authentication required', 530))
        if ((stream as unknown as { sizeExceeded?: boolean }).sizeExceeded || size > config.maxMessageBytes) return callback(smtpError('Message too large', 552))
        const mailFrom = session.envelope.mailFrom
        deps
          .submit({
            credentialId: user.credentialId,
            envelopeFrom: mailFrom ? mailFrom.address : '',
            envelopeRecipients: session.envelope.rcptTo.map((r) => r.address),
            raw: Buffer.concat(chunks),
          })
          .then((result) => {
            metrics.accepted++
            sentPerCredential.hit(user.credentialId)
            callback(null, `Queued as ${result.messageId}`)
          })
          .catch((error) => {
            if (error instanceof SubmissionRejectedError) {
              metrics.rejected++
              return callback(smtpError(error.message, 550))
            }
            metrics.tempFailures++
            callback(smtpError(error instanceof ApiUnavailableError ? 'Temporary failure, try again later' : 'Temporary failure', 451))
          })
      })
    },
  })
  server.on('error', (error) => console.error('[smtp-gateway] server error:', error.message))
  return server
}
