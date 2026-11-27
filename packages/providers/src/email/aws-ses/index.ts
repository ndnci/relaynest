import { SESv2Client } from '@aws-sdk/client-sesv2'
import { SESClient } from '@aws-sdk/client-ses'
import { S3Client } from '@aws-sdk/client-s3'
import { SQSClient } from '@aws-sdk/client-sqs'
import { SNSClient } from '@aws-sdk/client-sns'
import { IAMClient } from '@aws-sdk/client-iam'
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts'
import type { EmailProvider, ProviderDefinition } from '@relaynest/provider-contracts'
import { capabilities, timed } from '../../util.js'
import { iamCredentials, mainCredentials } from './clients.js'
import { sesConfigFields, sesConfigSchema, type SesConfig } from './config.js'
import { SesDomains, SesSending, SesStatistics } from './sending.js'
import { SesSmtpCredentials } from './smtp.js'
import { SesReceiving } from './receiving.js'
import { SesInfrastructure } from './infrastructure.js'
import { GetAccountCommand } from '@aws-sdk/client-sesv2'

export { parseSesQueueMessage } from './notifications.js'
export { buildSmtpPolicy } from './smtp.js'
export { SES_RECEIVING_REGIONS, SES_SMTP_REGIONS } from './config.js'

export const awsSesDefinition: ProviderDefinition<SesConfig, EmailProvider> = {
  key: 'aws-ses',
  kind: 'email',
  displayName: 'Amazon SES',
  maturity: 'stable',
  docsUrl: 'https://docs.aws.amazon.com/ses/latest/dg/Welcome.html',
  description: 'Sending via the SES v2 API, domain verification with Easy DKIM, custom MAIL FROM, scoped IAM SMTP credentials, and receiving through S3 + SNS + SQS.',
  limitations: [
    'SES does not provide mailboxes or IMAP access. Received mail is stored by Relaynest (or an optional Stalwart server).',
    'Receiving is only available in some regions and always goes through an Amazon S3 ingress bucket.',
    'New accounts start in the SES sandbox: you can only send to verified addresses until production access is granted.',
    'SMTP credentials are region-specific and cannot be derived from temporary (STS) credentials.',
  ],
  configFields: sesConfigFields,
  configSchema: sesConfigSchema as unknown as ProviderDefinition<SesConfig, EmailProvider>['configSchema'],
  secretFields: ['secretAccessKey', 'iamSecretAccessKey'],
  create(config) {
    const credentials = mainCredentials(config)
    const receivingRegion = config.receivingRegion ?? config.region
    const sesV2 = new SESv2Client({ region: config.region, credentials })
    const sesV1 = new SESClient({ region: config.region, credentials })
    const sesV1Receiving = new SESClient({ region: receivingRegion, credentials })
    const s3 = new S3Client({ region: receivingRegion, credentials })
    const sqs = new SQSClient({ region: receivingRegion, credentials })
    const sns = new SNSClient({ region: receivingRegion, credentials })
    const sts = new STSClient({ region: config.region, credentials })
    const iamCreds = iamCredentials(config)
    const smtp = iamCreds
      ? new SesSmtpCredentials(new IAMClient({ region: 'us-east-1', credentials: iamCreds }), new STSClient({ region: config.region, credentials: iamCreds }), config)
      : undefined

    return {
      key: 'aws-ses',
      capabilities: capabilities({
        canSend: true,
        canReceive: config.receivingEnabled,
        supportsRawMimeSend: true,
        supportsInboundQueue: config.receivingEnabled,
        supportsInboundRawMime: config.receivingEnabled,
        supportsNativeSmtp: true,
        supportsScopedSmtpCredentials: Boolean(smtp),
        supportsDomainVerification: true,
        supportsDeliveryEvents: true,
        supportsBounceEvents: true,
        supportsSendingStatistics: true,
        supportsInfrastructureProvisioning: true,
      }),
      healthCheck: () =>
        timed(async () => {
          const identity = await sts.send(new GetCallerIdentityCommand({}))
          const account = await sesV2.send(new GetAccountCommand({}))
          return `Account ${identity.Account}, sending ${account.SendingEnabled ? 'enabled' : 'disabled'}, ${account.ProductionAccessEnabled ? 'production' : 'sandbox'} mode in ${config.region}`
        }),
      sending: new SesSending(sesV2, config),
      domains: new SesDomains(sesV2, config),
      statistics: new SesStatistics(sesV2, sesV1),
      smtp,
      // The queue also carries delivery events, so it is polled whenever configured.
      receiving: config.sqsQueueUrl ? new SesReceiving(s3, sqs, config) : undefined,
      infrastructure: new SesInfrastructure({ s3, sns, sqs, sesV1: sesV1Receiving, sesV2, sts }, config),
    }
  },
}
