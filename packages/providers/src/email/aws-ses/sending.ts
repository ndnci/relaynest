import type { SESv2Client} from '@aws-sdk/client-sesv2';
import { SendEmailCommand, GetAccountCommand, CreateEmailIdentityCommand, GetEmailIdentityCommand, PutEmailIdentityMailFromAttributesCommand, DeleteEmailIdentityCommand } from '@aws-sdk/client-sesv2'
import type { SESClient} from '@aws-sdk/client-ses';
import { GetSendStatisticsCommand } from '@aws-sdk/client-ses'
import type {
  DomainOptions,
  DomainRegistration,
  DomainVerificationProvider,
  EmailSendingProvider,
  EmailStatisticsProvider,
  OutboundEmail,
  RequiredDnsRecord,
  SendResult,
  SendingQuota,
  SendingStatistics,
} from '@relaynest/provider-contracts'
import type { SesConfig } from './config.js'
import { awsError } from './errors.js'

export class SesSending implements EmailSendingProvider {
  constructor(private readonly client: SESv2Client, private readonly config: SesConfig) {}

  async send(message: OutboundEmail): Promise<SendResult> {
    try {
      const result = await this.client.send(
        new SendEmailCommand({
          FromEmailAddress: message.from,
          Destination: { ToAddresses: message.envelopeRecipients },
          Content: { Raw: { Data: new Uint8Array(message.rawMime) } },
          ConfigurationSetName: this.config.configurationSetName || undefined,
          EmailTags: [{ Name: 'relaynest_message_id', Value: message.relaynestMessageId.replace(/[^A-Za-z0-9_-]/g, '_') }],
        })
      )
      if (!result.MessageId) throw new Error('SES did not return a MessageId')
      return { providerMessageId: result.MessageId }
    } catch (error) {
      throw awsError(error)
    }
  }
}

export class SesDomains implements DomainVerificationProvider {
  constructor(private readonly client: SESv2Client, private readonly config: SesConfig) {}

  async registerDomain(domain: string, options: DomainOptions): Promise<DomainRegistration> {
    try {
      await this.client.send(
        new CreateEmailIdentityCommand({
          EmailIdentity: domain,
          ConfigurationSetName: this.config.configurationSetName || undefined,
        })
      )
    } catch (error) {
      const e = awsError(error)
      if (e.code !== 'conflict') throw e
    }
    if (options.mailFromDomain) {
      try {
        await this.client.send(
          new PutEmailIdentityMailFromAttributesCommand({
            EmailIdentity: domain,
            MailFromDomain: options.mailFromDomain,
            BehaviorOnMxFailure: 'USE_DEFAULT_VALUE',
          })
        )
      } catch (error) {
        throw awsError(error)
      }
    }
    return this.getDomain(domain)
  }

  async getDomain(domain: string): Promise<DomainRegistration> {
    try {
      const identity = await this.client.send(new GetEmailIdentityCommand({ EmailIdentity: domain }))
      const records: RequiredDnsRecord[] = (identity.DkimAttributes?.Tokens ?? []).map((token) => ({
        type: 'CNAME',
        name: `${token}._domainkey.${domain}`,
        value: `${token}.dkim.amazonses.com`,
        purpose: 'dkim',
      }))
      const mailFrom = identity.MailFromAttributes?.MailFromDomain
      if (mailFrom) {
        records.push(
          { type: 'MX', name: mailFrom, value: `feedback-smtp.${this.config.region}.amazonses.com`, priority: 10, purpose: 'mail_from_mx' },
          { type: 'TXT', name: mailFrom, value: 'v=spf1 include:amazonses.com ~all', purpose: 'mail_from_spf', spfMechanism: 'include:amazonses.com' }
        )
      }
      const dkimOk = identity.DkimAttributes?.Status === 'SUCCESS'
      const failed = identity.DkimAttributes?.Status === 'FAILED'
      return {
        providerDomainId: domain,
        status: identity.VerifiedForSendingStatus && dkimOk ? 'verified' : failed ? 'failed' : 'pending',
        records,
        details: {
          verifiedForSending: identity.VerifiedForSendingStatus ?? false,
          dkimStatus: identity.DkimAttributes?.Status,
          mailFromDomain: mailFrom,
          mailFromStatus: identity.MailFromAttributes?.MailFromDomainStatus,
          sendingRegion: this.config.region,
        },
      }
    } catch (error) {
      throw awsError(error)
    }
  }

  /** SES verifies automatically once DNS propagates; re-reading the identity is the verification check. */
  async verifyDomain(domain: string): Promise<DomainRegistration> {
    return this.getDomain(domain)
  }

  async removeDomain(domain: string): Promise<void> {
    try {
      await this.client.send(new DeleteEmailIdentityCommand({ EmailIdentity: domain }))
    } catch (error) {
      const e = awsError(error)
      if (e.code !== 'not_found') throw e
    }
  }
}

export class SesStatistics implements EmailStatisticsProvider {
  constructor(private readonly v2: SESv2Client, private readonly v1: SESClient) {}

  async getSendingQuota(): Promise<SendingQuota> {
    try {
      const account = await this.v2.send(new GetAccountCommand({}))
      return {
        max24HourSend: account.SendQuota?.Max24HourSend ?? 0,
        sentLast24Hours: account.SendQuota?.SentLast24Hours ?? 0,
        maxSendRate: account.SendQuota?.MaxSendRate ?? 0,
      }
    } catch (error) {
      throw awsError(error)
    }
  }

  async getSendingStatistics(): Promise<SendingStatistics> {
    try {
      const stats = await this.v1.send(new GetSendStatisticsCommand({}))
      return {
        points: (stats.SendDataPoints ?? [])
          .map((p) => ({
            timestamp: (p.Timestamp ?? new Date()).toISOString(),
            deliveryAttempts: p.DeliveryAttempts ?? 0,
            bounces: p.Bounces ?? 0,
            complaints: p.Complaints ?? 0,
            rejects: p.Rejects ?? 0,
          }))
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      }
    } catch (error) {
      throw awsError(error)
    }
  }
}
