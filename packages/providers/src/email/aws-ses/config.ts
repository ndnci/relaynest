import { z } from 'zod'
import type { ConfigField } from '@relaynest/provider-contracts'

const region = z.string().regex(/^[a-z]{2}(-gov)?-[a-z]+-\d$/, 'Invalid AWS region')

export const sesConfigSchema = z
  .object({
    region,
    authMode: z.enum(['access_keys', 'assume_role']).default('access_keys'),
    accessKeyId: z.string().min(16),
    secretAccessKey: z.string().min(16),
    roleArn: z.string().startsWith('arn:aws').optional().or(z.literal('').transform(() => undefined)),
    externalId: z.string().optional(),
    configurationSetName: z.string().optional(),
    receivingEnabled: z.boolean().default(false),
    receivingRegion: region.optional().or(z.literal('').transform(() => undefined)),
    ingressBucket: z.string().optional(),
    ingressPrefix: z.string().default('relaynest-inbound/'),
    sqsQueueUrl: z.string().url().optional().or(z.literal('').transform(() => undefined)),
    deleteFromIngressAfterStore: z.boolean().default(true),
    iamProvisioning: z.enum(['disabled', 'main_credentials', 'dedicated_credentials']).default('disabled'),
    iamAccessKeyId: z.string().optional(),
    iamSecretAccessKey: z.string().optional(),
    iamPath: z.string().regex(/^\/([\w+=,.@-]+\/)*$/).default('/relaynest/'),
  })
  .refine((c) => c.authMode !== 'assume_role' || Boolean(c.roleArn), { message: 'roleArn is required for assume_role', path: ['roleArn'] })
  .refine((c) => c.iamProvisioning !== 'dedicated_credentials' || (c.iamAccessKeyId && c.iamSecretAccessKey), {
    message: 'Dedicated IAM credentials are required',
    path: ['iamAccessKeyId'],
  })
  .refine((c) => !c.receivingEnabled || (c.ingressBucket && c.sqsQueueUrl), {
    message: 'Receiving requires an S3 ingress bucket and an SQS queue URL (use the provisioning plan to create them)',
    path: ['ingressBucket'],
  })

export type SesConfig = z.infer<typeof sesConfigSchema>

export const sesConfigFields: ConfigField[] = [
  { key: 'region', type: 'string', required: true, placeholder: 'eu-west-3' },
  { key: 'authMode', type: 'select', required: true, default: 'access_keys', options: [ { value: 'access_keys', label: 'Access keys' }, { value: 'assume_role', label: 'Assume IAM role (STS)' } ] },
  { key: 'accessKeyId', type: 'string', required: true },
  { key: 'secretAccessKey', type: 'secret', required: true },
  { key: 'roleArn', type: 'string', required: false, showWhen: { field: 'authMode', equals: ['assume_role'] } },
  { key: 'externalId', type: 'string', required: false, showWhen: { field: 'authMode', equals: ['assume_role'] } },
  { key: 'configurationSetName', type: 'string', required: false, placeholder: 'relaynest-events' },
  { key: 'receivingEnabled', type: 'boolean', required: false, default: false },
  { key: 'receivingRegion', type: 'string', required: false, placeholder: 'eu-west-1', showWhen: { field: 'receivingEnabled', equals: [true] } },
  { key: 'ingressBucket', type: 'string', required: false, showWhen: { field: 'receivingEnabled', equals: [true] } },
  { key: 'ingressPrefix', type: 'string', required: false, default: 'relaynest-inbound/', showWhen: { field: 'receivingEnabled', equals: [true] } },
  { key: 'sqsQueueUrl', type: 'url', required: false, showWhen: { field: 'receivingEnabled', equals: [true] } },
  { key: 'deleteFromIngressAfterStore', type: 'boolean', required: false, default: true, showWhen: { field: 'receivingEnabled', equals: [true] } },
  { key: 'iamProvisioning', type: 'select', required: true, default: 'disabled', options: [ { value: 'disabled', label: 'Disabled' }, { value: 'main_credentials', label: 'Use the main credentials' }, { value: 'dedicated_credentials', label: 'Use dedicated IAM credentials' } ] },
  { key: 'iamAccessKeyId', type: 'string', required: false, showWhen: { field: 'iamProvisioning', equals: ['dedicated_credentials'] } },
  { key: 'iamSecretAccessKey', type: 'secret', required: false, showWhen: { field: 'iamProvisioning', equals: ['dedicated_credentials'] } },
  { key: 'iamPath', type: 'string', required: false, default: '/relaynest/', showWhen: { field: 'iamProvisioning', equals: ['main_credentials', 'dedicated_credentials'] } },
]

/** Regions supporting SES email receiving (AWS General Reference, checked 2026-11). */
export const SES_RECEIVING_REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'af-south-1', 'ap-south-1', 'ap-northeast-1',
  'ap-northeast-2', 'ap-northeast-3', 'ap-southeast-1', 'ap-southeast-2', 'ap-southeast-3', 'ca-central-1',
  'eu-central-1', 'eu-north-1', 'eu-south-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'il-central-1',
  'me-south-1', 'sa-east-1',
]

/** Regions exposing the SES SMTP interface (AWS docs, checked 2026-11). */
export const SES_SMTP_REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ap-south-1', 'ap-northeast-1', 'ap-northeast-2',
  'ap-northeast-3', 'ap-southeast-1', 'ap-southeast-2', 'ca-central-1', 'eu-central-1', 'eu-north-1',
  'eu-west-1', 'eu-west-2', 'eu-west-3', 'sa-east-1', 'us-gov-west-1', 'us-gov-east-1',
]
