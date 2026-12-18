import vine from '@vinejs/vine'
import {
  IDENTITY_MODES,
  PROVIDER_KINDS,
  ROUTING_RULE_MATCH_TYPES,
  WORKSPACE_ROLES,
  SCOPES,
} from '@relaynest/shared'

export const uuid = () => vine.string().uuid()

export const signupValidator = vine.create({
  fullName: vine.string().trim().maxLength(120).optional(),
  email: vine.string().trim().email().maxLength(254),
  password: vine.string().minLength(12).maxLength(256),
  workspaceName: vine.string().trim().minLength(2).maxLength(120).optional(),
})

export const loginValidator = vine.create({
  email: vine.string().trim().email(),
  password: vine.string().maxLength(256),
})

export const workspaceValidator = vine.create({
  name: vine.string().trim().minLength(2).maxLength(120),
})

export const workspaceSettingsValidator = vine.create({
  name: vine.string().trim().minLength(2).maxLength(120).optional(),
  settings: vine
    .object({
      smtpGatewayHost: vine.string().trim().maxLength(253).nullable().optional(),
      smtpGatewayPort: vine.number().min(1).max(65535).nullable().optional(),
      maxMessageBytes: vine
        .number()
        .min(1024)
        .max(150 * 1024 * 1024)
        .nullable()
        .optional(),
      allowRemoteImagesByDefault: vine.boolean().optional(),
    })
    .optional(),
})

export const memberValidator = vine.create({
  email: vine.string().trim().email(),
  fullName: vine.string().trim().maxLength(120).optional(),
  role: vine.enum(WORKSPACE_ROLES),
  password: vine.string().minLength(12).maxLength(256).optional(),
})

export const memberRoleValidator = vine.create({ role: vine.enum(WORKSPACE_ROLES) })

export const passwordChangeValidator = vine.create({
  currentPassword: vine.string(),
  newPassword: vine.string().minLength(12).maxLength(256),
})

export const providerCreateValidator = vine.create({
  kind: vine.enum(PROVIDER_KINDS),
  providerKey: vine.string().trim().maxLength(40),
  name: vine.string().trim().minLength(1).maxLength(120),
  config: vine.record(vine.any()),
  isDefault: vine.boolean().optional(),
})

export const providerUpdateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  config: vine.record(vine.any()).optional(),
  isDefault: vine.boolean().optional(),
})

export const providerTestDraftValidator = vine.create({
  kind: vine.enum(PROVIDER_KINDS),
  providerKey: vine.string().trim().maxLength(40),
  config: vine.record(vine.any()),
})

export const infrastructureValidator = vine.create({
  domainIds: vine.array(uuid()).minLength(1),
  confirm: vine.boolean().optional(),
})

export const endpointSecretValidator = vine.create({
  secret: vine.string().minLength(8).maxLength(512),
})

export const domainDiagnoseValidator = vine.create({
  name: vine.string().trim().maxLength(253),
  count: vine.number().min(1).max(10).optional(),
})

export const domainCreateValidator = vine.create({
  name: vine.string().trim().maxLength(253),
  emailProviderId: uuid().nullable().optional(),
  receivingProviderId: uuid().nullable().optional(),
  dnsProviderId: uuid().nullable().optional(),
  mailFromSubdomain: vine
    .string()
    .trim()
    .regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i)
    .nullable()
    .optional(),
  receivingEnabled: vine.boolean(),
  acknowledgeExistingMx: vine.boolean().optional(),
})

export const domainUpdateValidator = vine.create({
  dnsProviderId: uuid().nullable().optional(),
  catchAllEnabled: vine.boolean().optional(),
  catchAllMailboxId: uuid().nullable().optional(),
})

export const dnsApplyValidator = vine.create({
  recordIds: vine.array(uuid()).minLength(1),
  confirm: vine.literal(true),
})

export const inboundConfigureValidator = vine.create({
  providerSecret: vine.string().minLength(8).maxLength(512).optional(),
})

export const identityCreateValidator = vine.create({
  address: vine.string().trim().email().maxLength(254),
  displayName: vine.string().trim().maxLength(120).nullable().optional(),
  mode: vine.enum(IDENTITY_MODES),
  mailboxId: uuid().nullable().optional(),
  createMailbox: vine.string().trim().minLength(1).maxLength(120).nullable().optional(),
  sendingProviderId: uuid().nullable().optional(),
})

export const identityUpdateValidator = vine.create({
  displayName: vine.string().trim().maxLength(120).nullable().optional(),
  mode: vine.enum(IDENTITY_MODES).optional(),
  mailboxId: uuid().nullable().optional(),
  sendingProviderId: uuid().nullable().optional(),
})

export const aliasCreateValidator = vine.create({
  address: vine.string().trim().email().maxLength(254),
  identityId: uuid().nullable().optional(),
  mailboxId: uuid().nullable().optional(),
  forwardTo: vine.array(vine.string().trim().email()).maxLength(10).optional(),
  enabled: vine.boolean().optional(),
  expiresAt: vine.string().trim().maxLength(40).nullable().optional(),
})

export const aliasUpdateValidator = vine.create({
  identityId: uuid().nullable().optional(),
  mailboxId: uuid().nullable().optional(),
  forwardTo: vine.array(vine.string().trim().email()).maxLength(10).optional(),
  enabled: vine.boolean().optional(),
  expiresAt: vine.string().trim().maxLength(40).nullable().optional(),
})

export const ruleValidator = vine.create({
  domainId: uuid().nullable().optional(),
  matchType: vine.enum(ROUTING_RULE_MATCH_TYPES),
  pattern: vine.string().trim().minLength(1).maxLength(200),
  mailboxId: uuid(),
  priority: vine.number().min(0).max(10000).optional(),
  enabled: vine.boolean().optional(),
})

export const mailboxCreateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
  backend: vine.enum(['relaynest', 'external'] as const).optional(),
  mailboxProviderId: uuid().nullable().optional(),
  externalAddress: vine.string().trim().email().nullable().optional(),
  syncFolder: vine.string().trim().maxLength(200).nullable().optional(),
})

export const mailboxUpdateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
})

export const smtpCreateValidator = vine.create({
  identityId: uuid(),
  type: vine.enum(['gateway', 'native'] as const),
  name: vine.string().trim().minLength(1).maxLength(120),
  providerConnectionId: uuid().optional(),
  rateLimitPerHour: vine.number().min(1).max(100000).optional(),
})

export const smtpTestValidator = vine.create({
  password: vine.string().minLength(1).maxLength(512),
})

const addressList = () => vine.array(vine.string().trim().maxLength(320)).maxLength(100)
const attachments = () =>
  vine
    .array(
      vine.object({
        filename: vine.string().trim().minLength(1).maxLength(255),
        contentType: vine.string().trim().maxLength(255).optional(),
        contentBase64: vine.string(),
      })
    )
    .maxLength(20)
    .optional()

export const sendValidator = vine.create({
  identityId: uuid().optional(),
  from: vine.string().trim().maxLength(320),
  to: addressList(),
  cc: addressList().optional(),
  bcc: addressList().optional(),
  replyTo: addressList().optional(),
  subject: vine.string().maxLength(998),
  text: vine.string().maxLength(5_000_000).optional(),
  html: vine.string().maxLength(10_000_000).optional(),
  headers: vine.record(vine.string().maxLength(998)).optional(),
  scheduledAt: vine.string().optional(),
  attachments: attachments(),
})

export const replyValidator = vine.create({
  identityId: uuid().optional(),
  from: vine.string().trim().maxLength(320).optional(),
  text: vine.string().maxLength(5_000_000).optional(),
  html: vine.string().maxLength(10_000_000).optional(),
  replyAll: vine.boolean().optional(),
  attachments: attachments(),
})

export const forwardValidator = vine.create({
  identityId: uuid().optional(),
  from: vine.string().trim().maxLength(320).optional(),
  to: addressList().minLength(1),
  text: vine.string().maxLength(5_000_000).optional(),
})

export const messageUpdateValidator = vine.create({
  isRead: vine.boolean().optional(),
  isArchived: vine.boolean().optional(),
})

export const tokenCreateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  kind: vine.enum(['mcp', 'api'] as const),
  scopes: vine.array(vine.enum(SCOPES)).minLength(1),
  identityIds: vine.array(uuid()).nullable().optional(),
  mailboxIds: vine.array(uuid()).nullable().optional(),
  expiresInDays: vine.number().min(1).max(3650).nullable().optional(),
})

export const retentionValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  mailboxId: uuid().nullable().optional(),
  deleteMessagesAfterDays: vine.number().min(1).max(36500).nullable().optional(),
  deleteAttachmentsAfterDays: vine.number().min(1).max(36500).nullable().optional(),
  includeOutbound: vine.boolean().optional(),
  enabled: vine.boolean().optional(),
})

export const storageDefaultValidator = vine.create({ providerConnectionId: uuid().nullable() })

export const smtpInternalAuthValidator = vine.create({
  username: vine.string().maxLength(254),
  password: vine.string().maxLength(512),
  ip: vine.string().maxLength(64).optional(),
})

export const smtpInternalSubmitValidator = vine.create({
  credentialId: uuid(),
  envelopeFrom: vine.string().maxLength(320),
  envelopeRecipients: vine.array(vine.string().maxLength(320)).minLength(1).maxLength(100),
  rawBase64: vine.string(),
})

export const aiConnectionCreateValidator = vine.create({
  providerKey: vine.string().trim().maxLength(40),
  name: vine.string().trim().minLength(1).maxLength(120),
  apiKey: vine.string().trim().maxLength(500).nullable().optional(),
  baseUrl: vine.string().trim().maxLength(500).nullable().optional(),
  defaultModel: vine.string().trim().maxLength(200).nullable().optional(),
})

export const aiConnectionUpdateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120).optional(),
  apiKey: vine.string().trim().maxLength(500).nullable().optional(),
  baseUrl: vine.string().trim().maxLength(500).nullable().optional(),
  defaultModel: vine.string().trim().maxLength(200).nullable().optional(),
})

export const aiDraftModelsValidator = vine.create({
  providerKey: vine.string().trim().maxLength(40),
  apiKey: vine.string().trim().maxLength(500).nullable().optional(),
  baseUrl: vine.string().trim().maxLength(500).nullable().optional(),
  /** Reuse the stored key of this connection when no new key is typed. */
  connectionId: uuid().optional(),
})

export const aiChatValidator = vine.create({
  conversationId: uuid().optional(),
  message: vine.string().trim().maxLength(8000).optional(),
  model: vine.string().trim().maxLength(200).optional(),
  approvals: vine
    .array(vine.object({ toolCallId: vine.string().maxLength(120), approved: vine.boolean() }))
    .maxLength(20)
    .optional(),
})
