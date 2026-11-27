import { fromTemporaryCredentials } from '@aws-sdk/credential-providers'
import type { AwsCredentialIdentity, AwsCredentialIdentityProvider } from '@aws-sdk/types'
import type { SesConfig } from './config.js'

export type AwsCredentials = AwsCredentialIdentity | AwsCredentialIdentityProvider

/** Builds the credential chain for the main SES connection (static keys or STS AssumeRole). */
export function mainCredentials(config: SesConfig): AwsCredentials {
  const base = { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }
  if (config.authMode === 'assume_role' && config.roleArn) {
    return fromTemporaryCredentials({
      masterCredentials: base,
      params: {
        RoleArn: config.roleArn,
        RoleSessionName: 'relaynest',
        ExternalId: config.externalId || undefined,
        DurationSeconds: 3600,
      },
    })
  }
  return base
}

/** Credentials used for IAM SMTP user provisioning; null when disabled. */
export function iamCredentials(config: SesConfig): AwsCredentials | null {
  if (config.iamProvisioning === 'disabled') return null
  if (config.iamProvisioning === 'dedicated_credentials') {
    return { accessKeyId: config.iamAccessKeyId!, secretAccessKey: config.iamSecretAccessKey! }
  }
  return mainCredentials(config)
}
