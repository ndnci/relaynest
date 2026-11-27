import { createServer } from 'node:http'
import { config } from './config.js'
import { createSmtpServer, metrics } from './server.js'

if (!config.internalToken) {
  console.error('[smtp-gateway] INTERNAL_API_TOKEN is required')
  process.exit(1)
}
if (!config.tlsKeyPath || !config.tlsCertPath) {
  console.warn('[smtp-gateway] No TLS certificate configured (SMTP_TLS_KEY_PATH / SMTP_TLS_CERT_PATH): using the built-in self-signed certificate. Configure a real certificate for production.')
}

const submission = createSmtpServer(false)
const implicitTls = createSmtpServer(true)
submission.listen(config.submissionPort, () => console.info(`[smtp-gateway] submission (STARTTLS) listening on ${config.submissionPort}`))
implicitTls.listen(config.tlsPort, () => console.info(`[smtp-gateway] submissions (implicit TLS) listening on ${config.tlsPort}`))

const health = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'ok', hostname: config.hostname, ports: { submission: config.submissionPort, tls: config.tlsPort }, metrics }))
    return
  }
  res.writeHead(404).end()
})
health.listen(config.healthPort, () => console.info(`[smtp-gateway] health on ${config.healthPort}`))

const shutdown = () => {
  console.info('[smtp-gateway] shutting down')
  submission.close(() => implicitTls.close(() => health.close(() => process.exit(0))))
  setTimeout(() => process.exit(0), 10_000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
