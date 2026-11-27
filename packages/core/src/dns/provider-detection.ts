/** Known mailbox / email service providers, detected from MX hosts and SPF includes. */
interface Signature {
  id: string
  name: string
  mx: RegExp[]
  spf: RegExp[]
  /** True for providers hosting real user mailboxes (changing MX breaks existing mail). */
  hostsMailboxes: boolean
}

const SIGNATURES: Signature[] = [
  { id: 'google_workspace', name: 'Google Workspace', mx: [/(^|\.)google\.com$/, /(^|\.)googlemail\.com$/], spf: [/_spf\.google\.com/], hostsMailboxes: true },
  { id: 'microsoft_365', name: 'Microsoft 365', mx: [/\.mail\.protection\.outlook\.com$/, /\.outlook\.com$/], spf: [/spf\.protection\.outlook\.com/], hostsMailboxes: true },
  { id: 'zoho', name: 'Zoho Mail', mx: [/(^|\.)zoho\.(com|eu|in|com\.au|jp)$/, /zohomail/], spf: [/zoho\.(com|eu|in)/], hostsMailboxes: true },
  { id: 'proton', name: 'Proton Mail', mx: [/(^|\.)protonmail\.ch$/, /(^|\.)proton\.me$/], spf: [/_spf\.protonmail\.ch/], hostsMailboxes: true },
  { id: 'fastmail', name: 'Fastmail', mx: [/(^|\.)messagingengine\.com$/, /(^|\.)fastmail\.com$/], spf: [/spf\.messagingengine\.com/], hostsMailboxes: true },
  { id: 'icloud', name: 'iCloud Mail', mx: [/(^|\.)icloud\.com$/], spf: [/icloud\.com/], hostsMailboxes: true },
  { id: 'ovh', name: 'OVHcloud Mail', mx: [/(^|\.)ovh\.net$/], spf: [/mx\.ovh\.com/, /ovh\.net/], hostsMailboxes: true },
  { id: 'ionos', name: 'IONOS', mx: [/(^|\.)ionos\.(com|de|fr|co\.uk)$/, /(^|\.)1and1\./], spf: [/ionos/, /1and1/], hostsMailboxes: true },
  { id: 'gandi', name: 'Gandi Mail', mx: [/(^|\.)gandi\.net$/], spf: [/_mailcust\.gandi\.net/], hostsMailboxes: true },
  { id: 'yandex', name: 'Yandex 360', mx: [/(^|\.)yandex\.(net|ru)$/], spf: [/_spf\.yandex\.net/], hostsMailboxes: true },
  { id: 'migadu', name: 'Migadu', mx: [/(^|\.)migadu\.com$/], spf: [/spf\.migadu\.com/], hostsMailboxes: true },
  { id: 'mxroute', name: 'MXroute', mx: [/(^|\.)mxrouting\.net$/, /(^|\.)mxlogin\.com$/], spf: [/mxroute\.com/], hostsMailboxes: true },
  { id: 'cloudflare_email_routing', name: 'Cloudflare Email Routing', mx: [/(^|\.)mx\.cloudflare\.net$/], spf: [/_spf\.mx\.cloudflare\.net/], hostsMailboxes: false },
  { id: 'aws_ses', name: 'Amazon SES', mx: [/^inbound-smtp\.[a-z0-9-]+\.amazonaws\.com$/, /^feedback-smtp\.[a-z0-9-]+\.amazonses\.com$/], spf: [/amazonses\.com/], hostsMailboxes: false },
  { id: 'mailgun', name: 'Mailgun', mx: [/(^|\.)mailgun\.org$/], spf: [/mailgun\.org/], hostsMailboxes: false },
  { id: 'postmark', name: 'Postmark', mx: [/^inbound\.postmarkapp\.com$/], spf: [/spf\.mtasv\.net/], hostsMailboxes: false },
  { id: 'brevo', name: 'Brevo', mx: [/(^|\.)sendinblue\.com$/, /(^|\.)brevo\.com$/], spf: [/sendinblue\.com/, /brevo\.com/], hostsMailboxes: false },
  { id: 'resend', name: 'Resend', mx: [/(^|\.)rmta\.net$/, /(^|\.)resend\.(com|app)$/], spf: [/resend/], hostsMailboxes: false },
  { id: 'sendgrid', name: 'SendGrid', mx: [/(^|\.)sendgrid\.net$/], spf: [/sendgrid\.net/], hostsMailboxes: false },
]

export interface DetectedProvider {
  id: string
  name: string
  source: 'mx' | 'spf'
  evidence: string
  hostsMailboxes: boolean
}

export function detectProviders(mxHosts: string[], spfRecord: string | null): DetectedProvider[] {
  const found = new Map<string, DetectedProvider>()
  for (const host of mxHosts) {
    for (const sig of SIGNATURES) {
      if (sig.mx.some((re) => re.test(host)) && !found.has(sig.id)) {
        found.set(sig.id, { id: sig.id, name: sig.name, source: 'mx', evidence: host, hostsMailboxes: sig.hostsMailboxes })
      }
    }
  }
  if (spfRecord) {
    for (const sig of SIGNATURES) {
      const re = sig.spf.find((r) => r.test(spfRecord))
      if (re && !found.has(sig.id)) {
        found.set(sig.id, { id: sig.id, name: sig.name, source: 'spf', evidence: re.source, hostsMailboxes: sig.hostsMailboxes })
      }
    }
  }
  return [...found.values()]
}
