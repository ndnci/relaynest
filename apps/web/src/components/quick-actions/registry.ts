import type { ComponentType } from 'react'
import type { Scope } from '@relaynest/shared'
import { IconAt, IconFilter, IconInbox, IconKey, IconMailForward, IconPlugConnected, IconRadar, IconRobot, IconSend, IconSparkles, IconUserPlus, IconWorldPlus, type Icon } from '@tabler/icons-react'
import type { QuickActionProps } from './types'
import { CreateAddressWizard } from './actions/create-address'
import { CreateAliasWizard } from './actions/create-alias'
import { CreateRoutingRuleWizard } from './actions/create-routing-rule'
import { ConnectProviderWizard } from './actions/connect-provider'
import { CheckDomainWizard } from './actions/check-domain'
import { CreateMailboxWizard } from './actions/create-mailbox'
import { CreateSmtpCredentialWizard } from './actions/create-smtp-credential'
import { CreateTokenWizard } from './actions/create-token'
import { AddMemberWizard } from './actions/add-member'
import { SendTestEmailWizard } from './actions/send-test-email'
import { AiSetupWizard } from '@/components/ai/ai-setup-wizard'

export type QuickActionGroup = 'addresses' | 'domains' | 'access' | 'messaging' | 'assistant'

export interface QuickAction {
  id: string
  group: QuickActionGroup
  icon: Icon
  color: string
  /** Scope required to run the action; hidden otherwise. */
  scope: Scope
  /** Either a wizard opened in place, or a page that already hosts the flow. */
  component?: ComponentType<QuickActionProps>
  href?: string
}

export const QUICK_ACTION_GROUPS: QuickActionGroup[] = ['addresses', 'domains', 'messaging', 'access', 'assistant']

export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'createAddress', group: 'addresses', icon: IconAt, color: 'nest', scope: 'identities:write', component: CreateAddressWizard },
  { id: 'createAlias', group: 'addresses', icon: IconMailForward, color: 'grape', scope: 'identities:write', component: CreateAliasWizard },
  { id: 'createMailbox', group: 'addresses', icon: IconInbox, color: 'teal', scope: 'mailboxes:write', component: CreateMailboxWizard },
  { id: 'createRule', group: 'addresses', icon: IconFilter, color: 'cyan', scope: 'mailboxes:write', component: CreateRoutingRuleWizard },
  { id: 'addDomain', group: 'domains', icon: IconWorldPlus, color: 'nest', scope: 'domains:write', href: '/domains/new' },
  { id: 'checkDomain', group: 'domains', icon: IconRadar, color: 'orange', scope: 'domains:read', component: CheckDomainWizard },
  { id: 'connectProvider', group: 'domains', icon: IconPlugConnected, color: 'violet', scope: 'providers:manage', component: ConnectProviderWizard },
  { id: 'sendTest', group: 'messaging', icon: IconSend, color: 'teal', scope: 'messages:send', component: SendTestEmailWizard },
  { id: 'createSmtp', group: 'messaging', icon: IconKey, color: 'yellow', scope: 'smtp:manage', component: CreateSmtpCredentialWizard },
  { id: 'createToken', group: 'access', icon: IconRobot, color: 'indigo', scope: 'tokens:manage', component: CreateTokenWizard },
  { id: 'addMember', group: 'access', icon: IconUserPlus, color: 'pink', scope: 'members:manage', component: AddMemberWizard },
  { id: 'setupAssistant', group: 'assistant', icon: IconSparkles, color: 'grape', scope: 'settings:manage', component: AiSetupWizard },
]
