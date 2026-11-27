/*
|--------------------------------------------------------------------------
| Routes
|--------------------------------------------------------------------------
| Public:     /health/*, /api/v1/auth/*, /api/webhooks/*
| Internal:   /api/internal/* (SMTP gateway, shared token)
| Protected:  /api/v1/* (session or bearer API/MCP token → principal)
*/
import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'
import { apiThrottle, authThrottle, sendThrottle, webhookThrottle } from '#start/limiter'

const HealthController = () => import('#controllers/health_controller')
const AuthController = () => import('#controllers/auth_controller')
const WorkspacesController = () => import('#controllers/workspaces_controller')
const ProvidersController = () => import('#controllers/providers_controller')
const DomainsController = () => import('#controllers/domains_controller')
const IdentitiesController = () => import('#controllers/identities_controller')
const MailboxesController = () => import('#controllers/mailboxes_controller')
const SmtpCredentialsController = () => import('#controllers/smtp_credentials_controller')
const MessagesController = () => import('#controllers/messages_controller')
const TokensController = () => import('#controllers/tokens_controller')
const AdminController = () => import('#controllers/admin_controller')
const WebhooksController = () => import('#controllers/webhooks_controller')
const InternalController = () => import('#controllers/internal_controller')
const OpenApiController = () => import('#controllers/openapi_controller')

router.get('/health/live', [HealthController, 'live'])
router.get('/health/ready', [HealthController, 'ready'])
router.get('/api/v1/openapi.json', [OpenApiController, 'spec'])
router.get('/api/docs', [OpenApiController, 'ui'])

router
  .group(() => {
    router.get('status', [AuthController, 'status'])
    router.post('signup', [AuthController, 'signup']).use(authThrottle)
    router.post('login', [AuthController, 'login']).use(authThrottle)
    router.post('logout', [AuthController, 'logout'])
    router.get('me', [AuthController, 'me'])
    router.post('password', [AuthController, 'changePassword']).use(authThrottle)
    router.post('workspaces', [WorkspacesController, 'store'])
  })
  .prefix('/api/v1/auth')

router
  .group(() => {
    router.post('inbound/:endpointId', [WebhooksController, 'inbound'])
    router
      .post('inbound/:endpointId/mime', [WebhooksController, 'inbound'])
      .as('webhooks.inbound_mime')
    router.post('events/:endpointId', [WebhooksController, 'events'])
  })
  .prefix('/api/webhooks')
  .use(webhookThrottle)

router
  .group(() => {
    router.post('smtp/authenticate', [InternalController, 'smtpAuthenticate'])
    router.post('smtp/submit', [InternalController, 'smtpSubmit'])
  })
  .prefix('/api/internal')
  .use(middleware.internal())

router
  .group(() => {
    router.get('overview', [AdminController, 'overview'])
    router.get('token/self', [TokensController, 'self'])

    router.get('workspace', [WorkspacesController, 'show'])
    router.patch('workspace', [WorkspacesController, 'update'])
    router.get('workspace/members', [WorkspacesController, 'members'])
    router.post('workspace/members', [WorkspacesController, 'addMember'])
    router.patch('workspace/members/:id', [WorkspacesController, 'updateMember'])
    router.delete('workspace/members/:id', [WorkspacesController, 'removeMember'])

    router.get('provider-definitions', [ProvidersController, 'definitions'])
    router.get('providers', [ProvidersController, 'index'])
    router.post('providers', [ProvidersController, 'store'])
    router.post('providers/test', [ProvidersController, 'testDraft'])
    router.get('providers/:id', [ProvidersController, 'show'])
    router.patch('providers/:id', [ProvidersController, 'update'])
    router.delete('providers/:id', [ProvidersController, 'destroy'])
    router.post('providers/:id/test', [ProvidersController, 'test'])
    router.get('providers/:id/statistics', [ProvidersController, 'statistics'])
    router.post('providers/:id/infrastructure/plan', [ProvidersController, 'infrastructurePlan'])
    router.post('providers/:id/infrastructure/apply', [ProvidersController, 'infrastructureApply'])
    router.get('providers/:id/zones', [ProvidersController, 'zones'])
    router.post('providers/:id/endpoints/:purpose', [ProvidersController, 'createEndpoint'])
    router.get('webhook-endpoints/:endpointId/secret', [ProvidersController, 'revealEndpoint'])
    router.put('webhook-endpoints/:endpointId/secret', [ProvidersController, 'setEndpointSecret'])

    router.get('domains', [DomainsController, 'index'])
    router.post('domains', [DomainsController, 'store'])
    router.post('domains/diagnose', [DomainsController, 'diagnose'])
    router.post('domains/suggest-subdomains', [DomainsController, 'suggest'])
    router.get('domains/:id', [DomainsController, 'show'])
    router.patch('domains/:id', [DomainsController, 'update'])
    router.delete('domains/:id', [DomainsController, 'destroy'])
    router.post('domains/:id/check', [DomainsController, 'check'])
    router.post('domains/:id/refresh', [DomainsController, 'refresh'])
    router.post('domains/:id/diagnose', [DomainsController, 'rediagnose'])
    router.get('domains/:id/dns/plan', [DomainsController, 'dnsPlan'])
    router.post('domains/:id/dns/apply', [DomainsController, 'dnsApply'])
    router.post('domains/:id/inbound', [DomainsController, 'configureInbound'])

    router.get('identities', [IdentitiesController, 'index'])
    router.post('identities', [IdentitiesController, 'store'])
    router.get('identities/:id', [IdentitiesController, 'show'])
    router.patch('identities/:id', [IdentitiesController, 'update'])
    router.delete('identities/:id', [IdentitiesController, 'destroy'])
    router.get('aliases', [IdentitiesController, 'aliases'])
    router.post('aliases', [IdentitiesController, 'storeAlias'])
    router.patch('aliases/:id', [IdentitiesController, 'updateAlias'])
    router.delete('aliases/:id', [IdentitiesController, 'destroyAlias'])
    router.get('routing-rules', [IdentitiesController, 'rules'])
    router.post('routing-rules', [IdentitiesController, 'storeRule'])
    router.delete('routing-rules/:id', [IdentitiesController, 'destroyRule'])

    router.get('mailboxes', [MailboxesController, 'index'])
    router.post('mailboxes', [MailboxesController, 'store'])
    router.get('mailboxes/:id', [MailboxesController, 'show'])
    router.patch('mailboxes/:id', [MailboxesController, 'update'])
    router.delete('mailboxes/:id', [MailboxesController, 'destroy'])
    router.post('mailboxes/:id/provision', [MailboxesController, 'provision'])
    router.post('mailboxes/:id/imap-password', [MailboxesController, 'rotateImapPassword'])
    router.post('mailboxes/:id/aliases/sync', [MailboxesController, 'syncAliases'])
    router.post('mailboxes/:id/sync', [MailboxesController, 'sync'])
    router.get('mailboxes/:id/export', [MailboxesController, 'export'])

    router.get('smtp-credentials', [SmtpCredentialsController, 'index'])
    router.post('smtp-credentials', [SmtpCredentialsController, 'store'])
    router.get('smtp-credentials/:id', [SmtpCredentialsController, 'show'])
    router.post('smtp-credentials/:id/rotate', [SmtpCredentialsController, 'rotate'])
    router.post('smtp-credentials/:id/revoke', [SmtpCredentialsController, 'revoke'])
    router.post('smtp-credentials/:id/test', [SmtpCredentialsController, 'test'])

    router.get('messages', [MessagesController, 'index'])
    router.post('messages/send', [MessagesController, 'send']).use(sendThrottle)
    router.get('messages/:id', [MessagesController, 'show'])
    router.get('messages/:id/raw', [MessagesController, 'raw'])
    router.patch('messages/:id', [MessagesController, 'update'])
    router.delete('messages/:id', [MessagesController, 'destroy'])
    router.post('messages/:id/reply', [MessagesController, 'reply']).use(sendThrottle)
    router.post('messages/:id/forward', [MessagesController, 'forward']).use(sendThrottle)
    router.get('threads/:id', [MessagesController, 'thread'])
    router.get('attachments/:id/download', [MessagesController, 'attachment'])

    router.get('tokens', [TokensController, 'index'])
    router.post('tokens', [TokensController, 'store'])
    router.post('tokens/:id/revoke', [TokensController, 'revoke'])

    router.get('audit-logs', [AdminController, 'audit'])
    router.get('storage', [AdminController, 'storage'])
    router.put('storage/default', [AdminController, 'setDefaultStorage'])
    router.post('retention-policies', [AdminController, 'storeRetention'])
    router.put('retention-policies/:id', [AdminController, 'updateRetention'])
    router.delete('retention-policies/:id', [AdminController, 'destroyRetention'])
    router.post('retention/run', [AdminController, 'runRetention'])
    router.get('system', [AdminController, 'system'])
    router.get('incoming-events', [AdminController, 'incomingEvents'])
    router.post('incoming-events/:id/retry', [AdminController, 'retryEvent'])
  })
  .prefix('/api/v1')
  .use([middleware.principal(), apiThrottle])
