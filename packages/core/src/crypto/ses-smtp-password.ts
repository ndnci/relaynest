import { createHmac } from 'node:crypto'

function hmac(key: Buffer | string, message: string): Buffer {
  return createHmac('sha256', key).update(message, 'utf8').digest()
}

/**
 * Derives an Amazon SES SMTP password from an IAM secret access key, following
 * the official algorithm (https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html).
 * Credentials are region-specific.
 */
export function deriveSesSmtpPassword(secretAccessKey: string, region: string): string {
  const date = '11111111'
  const service = 'ses'
  const terminal = 'aws4_request'
  const message = 'SendRawEmail'
  const version = Buffer.from([0x04])

  let signature = hmac(`AWS4${secretAccessKey}`, date)
  signature = hmac(signature, region)
  signature = hmac(signature, service)
  signature = hmac(signature, terminal)
  signature = hmac(signature, message)
  return Buffer.concat([version, signature]).toString('base64')
}
