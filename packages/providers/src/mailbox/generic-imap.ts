import { z } from 'zod'
import { ImapFlow } from 'imapflow'
import type { MailboxProvider, ProviderDefinition, SyncedMessage } from '@relaynest/provider-contracts'
import { timed } from '../util.js'

const schema = z.object({
  host: z.string().min(1),
  port: z.coerce.number().int().default(993),
  security: z.enum(['tls', 'starttls']).default('tls'),
  username: z.string().min(1),
  password: z.string().min(1),
  rejectUnauthorized: z.boolean().default(true),
  syncFolder: z.string().default('INBOX'),
  smtpHost: z.string().optional(),
  smtpPort: z.coerce.number().int().optional(),
})
type Cfg = z.infer<typeof schema>

export const genericImapDefinition: ProviderDefinition<Cfg, MailboxProvider> = {
  key: 'generic-imap',
  kind: 'mailbox',
  displayName: 'Generic IMAP mailbox',
  maturity: 'stable',
  docsUrl: 'https://github.com/relaynest/relaynest/blob/main/docs/imap.md',
  description: 'Connect an existing external IMAP mailbox and import its messages into a Relaynest mailbox.',
  limitations: [
    'Relaynest cannot create mailboxes or aliases on a generic IMAP server; it only reads (syncs) an existing account.',
    'The IMAP credentials are those of the external account; Relaynest never issues IMAP credentials for it.',
  ],
  configFields: [
    { key: 'host', type: 'string', required: true, placeholder: 'imap.example.net' },
    { key: 'port', type: 'number', required: true, default: 993 },
    { key: 'security', type: 'select', required: true, default: 'tls', options: [ { value: 'tls', label: 'Implicit TLS (993)' }, { value: 'starttls', label: 'STARTTLS (143)' } ] },
    { key: 'username', type: 'string', required: true },
    { key: 'password', type: 'secret', required: true },
    { key: 'rejectUnauthorized', type: 'boolean', required: false, default: true },
    { key: 'syncFolder', type: 'string', required: false, default: 'INBOX' },
    { key: 'smtpHost', type: 'string', required: false },
    { key: 'smtpPort', type: 'number', required: false },
  ],
  configSchema: schema as never,
  secretFields: ['password'],
  create(config, ctx) {
    const connect = async () => {
      await ctx.assertHostAllowed(config.host)
      const client = new ImapFlow({
        host: config.host,
        port: config.port,
        secure: config.security === 'tls',
        doSTARTTLS: config.security === 'starttls' ? true : undefined,
        auth: { user: config.username, pass: config.password },
        tls: { rejectUnauthorized: config.rejectUnauthorized },
        logger: false,
        socketTimeout: 60_000,
      })
      await client.connect()
      return client
    }
    return {
      key: 'generic-imap',
      capabilities: { provisionDomains: false, provisionMailboxes: false, manageAliases: false, imapAccess: true, smtpSubmission: Boolean(config.smtpHost), syncMessages: true },
      healthCheck: () => timed(async () => {
        const client = await connect()
        try {
          const status = await client.status(config.syncFolder, { messages: true })
          return `${status ? status.messages ?? 0 : 0} message(s) in ${config.syncFolder}`
        } finally {
          await client.logout()
        }
      }),
      getEndpoints: () => ({
        imap: { host: config.host, port: config.port, security: config.security },
        smtpSubmission: config.smtpHost ? { host: config.smtpHost, port: config.smtpPort ?? 587, security: 'starttls' } : undefined,
      }),
      async listFolders() {
        const client = await connect()
        try {
          return (await client.list()).map((f) => f.path)
        } finally {
          await client.logout()
        }
      },
      async fetchMessages({ folder, sinceUid, limit }) {
        const client = await connect()
        const out: SyncedMessage[] = []
        try {
          const lock = await client.getMailboxLock(folder)
          try {
            const from = sinceUid ? Number(sinceUid) + 1 : 1
            for await (const msg of client.fetch(`${from}:*`, { uid: true, source: true, internalDate: true, flags: true }, { uid: true })) {
              if (sinceUid && msg.uid <= Number(sinceUid)) continue
              if (!msg.source) continue
              out.push({ uid: String(msg.uid), rawMime: msg.source, receivedAt: new Date(msg.internalDate ?? Date.now()), flags: [...(msg.flags ?? [])] })
              if (out.length >= limit) break
            }
          } finally {
            lock.release()
          }
        } finally {
          await client.logout()
        }
        return out
      },
    }
  },
}
