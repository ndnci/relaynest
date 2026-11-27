import type {
  IAMClient} from '@aws-sdk/client-iam';
import {
  CreateUserCommand,
  PutUserPolicyCommand,
  CreateAccessKeyCommand,
  ListAccessKeysCommand,
  DeleteAccessKeyCommand,
  DeleteUserPolicyCommand,
  DeleteUserCommand,
  GetUserPolicyCommand,
} from '@aws-sdk/client-iam'
import type { STSClient} from '@aws-sdk/client-sts';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts'
import { deriveSesSmtpPassword } from '@relaynest/core'
import { ProviderError, type ScopedSmtpCredential, type SmtpCredentialProvider, type SmtpEndpoint } from '@relaynest/provider-contracts'
import { SES_SMTP_REGIONS, type SesConfig } from './config.js'
import { awsError } from './errors.js'

const POLICY_NAME = 'relaynest-ses-smtp-send'

/**
 * Least-privilege policy for an SES SMTP user: only `ses:SendRawEmail`, only on
 * the domain identity (plus configuration sets), only from the allowed addresses.
 */
export function buildSmtpPolicy(input: { region: string; accountId: string; identityDomain: string; allowedFromAddresses: string[] }) {
  return {
    Version: '2012-10-17',
    Statement: [
      {
        Sid: 'RelaynestScopedSmtpSend',
        Effect: 'Allow',
        Action: ['ses:SendRawEmail'],
        Resource: [
          `arn:aws:ses:${input.region}:${input.accountId}:identity/${input.identityDomain}`,
          ...input.allowedFromAddresses.map((a) => `arn:aws:ses:${input.region}:${input.accountId}:identity/${a}`),
          `arn:aws:ses:${input.region}:${input.accountId}:configuration-set/*`,
        ],
        Condition: { StringEquals: { 'ses:FromAddress': input.allowedFromAddresses } },
      },
    ],
  }
}

export class SesSmtpCredentials implements SmtpCredentialProvider {
  #accountId?: string

  constructor(
    private readonly iam: IAMClient,
    private readonly sts: STSClient,
    private readonly config: SesConfig
  ) {}

  getSmtpEndpoint(): SmtpEndpoint {
    return {
      host: `email-smtp.${this.config.region}.amazonaws.com`,
      port: 587,
      security: 'starttls',
      alternatePorts: [
        { port: 2587, security: 'starttls' },
        { port: 465, security: 'tls' },
        { port: 2465, security: 'tls' },
      ],
    }
  }

  async #account(): Promise<string> {
    if (!this.#accountId) {
      const identity = await this.sts.send(new GetCallerIdentityCommand({}))
      this.#accountId = identity.Account!
    }
    return this.#accountId
  }

  async provisionScopedCredential(input: { credentialName: string; allowedFromAddresses: string[]; identityDomain: string }): Promise<ScopedSmtpCredential> {
    if (!SES_SMTP_REGIONS.includes(this.config.region)) {
      throw new ProviderError('aws-ses', 'unsupported', `The SES SMTP interface is not available in ${this.config.region}`)
    }
    if (input.allowedFromAddresses.length === 0) {
      throw new ProviderError('aws-ses', 'invalid_request', 'At least one allowed From address is required')
    }
    const userName = `relaynest-smtp-${input.credentialName}`.replace(/[^\w+=,.@-]/g, '-').slice(0, 64)
    try {
      const accountId = await this.#account()
      const policy = buildSmtpPolicy({ region: this.config.region, accountId, identityDomain: input.identityDomain, allowedFromAddresses: input.allowedFromAddresses })
      await this.iam.send(
        new CreateUserCommand({
          UserName: userName,
          Path: this.config.iamPath,
          Tags: [
            { Key: 'managed-by', Value: 'relaynest' },
            { Key: 'relaynest-purpose', Value: 'ses-smtp' },
          ],
        })
      )
      await this.iam.send(new PutUserPolicyCommand({ UserName: userName, PolicyName: POLICY_NAME, PolicyDocument: JSON.stringify(policy) }))
      const key = await this.iam.send(new CreateAccessKeyCommand({ UserName: userName }))
      return {
        username: key.AccessKey!.AccessKeyId!,
        password: deriveSesSmtpPassword(key.AccessKey!.SecretAccessKey!, this.config.region),
        externalRef: userName,
        endpoint: this.getSmtpEndpoint(),
        restriction: { iamUser: userName, policy },
      }
    } catch (error) {
      throw awsError(error)
    }
  }

  async rotateScopedCredential(externalRef: string): Promise<ScopedSmtpCredential> {
    try {
      const existing = await this.iam.send(new ListAccessKeysCommand({ UserName: externalRef }))
      const key = await this.iam.send(new CreateAccessKeyCommand({ UserName: externalRef }))
      for (const old of existing.AccessKeyMetadata ?? []) {
        await this.iam.send(new DeleteAccessKeyCommand({ UserName: externalRef, AccessKeyId: old.AccessKeyId! }))
      }
      const policy = await this.iam.send(new GetUserPolicyCommand({ UserName: externalRef, PolicyName: POLICY_NAME }))
      return {
        username: key.AccessKey!.AccessKeyId!,
        password: deriveSesSmtpPassword(key.AccessKey!.SecretAccessKey!, this.config.region),
        externalRef,
        endpoint: this.getSmtpEndpoint(),
        restriction: { iamUser: externalRef, policy: JSON.parse(decodeURIComponent(policy.PolicyDocument ?? '%7B%7D')) },
      }
    } catch (error) {
      throw awsError(error)
    }
  }

  async revokeScopedCredential(externalRef: string): Promise<void> {
    try {
      const keys = await this.iam.send(new ListAccessKeysCommand({ UserName: externalRef }))
      for (const key of keys.AccessKeyMetadata ?? []) {
        await this.iam.send(new DeleteAccessKeyCommand({ UserName: externalRef, AccessKeyId: key.AccessKeyId! }))
      }
      await this.iam.send(new DeleteUserPolicyCommand({ UserName: externalRef, PolicyName: POLICY_NAME })).catch(() => undefined)
      await this.iam.send(new DeleteUserCommand({ UserName: externalRef }))
    } catch (error) {
      const e = awsError(error)
      if (e.code !== 'not_found') throw e
    }
  }
}
