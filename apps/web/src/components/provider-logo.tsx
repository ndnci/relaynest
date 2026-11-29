'use client'
import { ThemeIcon, type MantineSize } from '@mantine/core'
import {
  IconApi,
  IconBolt,
  IconBrandAws,
  IconBrandCloudflare,
  IconBrandMailgun,
  IconBrandOpenai,
  IconBucket,
  IconDatabase,
  IconFolder,
  IconInbox,
  IconListDetails,
  IconMail,
  IconMailForward,
  IconMailbox,
  IconPlug,
  IconServer2,
  IconWebhook,
  IconWorldWww,
  type Icon,
} from '@tabler/icons-react'
import { siAnthropic, siBrevo, siDeepseek, siGooglegemini, siMistralai, siOpenrouter, siOvh, siResend, type SimpleIcon } from 'simple-icons'

type Logo = { icon: Icon; color?: string } | { brand: SimpleIcon }

/**
 * Visual identity of every provider Relaynest knows about. Tabler icons come first (brand icons when
 * Tabler ships one, generic icons for protocol-level providers); brand marks Tabler does not cover come
 * from Simple Icons.
 */
const LOGOS: Record<string, Logo> = {
  // Email
  'aws-ses': { icon: IconBrandAws, color: '#FF9900' },
  resend: { brand: siResend },
  mailgun: { icon: IconBrandMailgun, color: '#F06B66' },
  postmark: { icon: IconMailbox, color: '#FFDE00' },
  brevo: { brand: siBrevo },
  cloudflare: { icon: IconBrandCloudflare, color: '#F38020' },
  'generic-smtp': { icon: IconMailForward },
  'generic-webhook': { icon: IconWebhook },
  // Storage
  local: { icon: IconFolder },
  s3: { icon: IconBrandAws, color: '#FF9900' },
  'cloudflare-r2': { icon: IconBrandCloudflare, color: '#F38020' },
  's3-compatible': { icon: IconBucket },
  // DNS
  route53: { icon: IconBrandAws, color: '#FF9900' },
  ovh: { brand: siOvh },
  manual: { icon: IconListDetails },
  // Mailbox
  'generic-imap': { icon: IconInbox },
  stalwart: { icon: IconServer2 },
  // AI
  openai: { icon: IconBrandOpenai },
  anthropic: { brand: siAnthropic },
  openrouter: { brand: siOpenrouter },
  deepseek: { brand: siDeepseek },
  mistral: { brand: siMistralai },
  google: { brand: siGooglegemini },
  groq: { icon: IconBolt, color: '#F55036' },
  'openai-compatible': { icon: IconApi },
}

const KIND_FALLBACK: Record<string, Icon> = { email: IconMail, storage: IconDatabase, dns: IconWorldWww, mailbox: IconInbox, ai: IconPlug }

const SIZES: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', { box: number; icon: number }> = {
  xs: { box: 22, icon: 14 },
  sm: { box: 28, icon: 17 },
  md: { box: 36, icon: 22 },
  lg: { box: 44, icon: 26 },
  xl: { box: 56, icon: 32 },
}

/** Brand marks that are (almost) black get the text color so they stay visible in dark mode. */
function brandColor(hex: string): string {
  const n = Number.parseInt(hex, 16)
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luminance < 0.2 ? 'currentColor' : `#${hex}`
}

export function ProviderLogo({ providerKey, kind, size = 'md', label }: { providerKey: string; kind?: string; size?: Extract<MantineSize, 'xs' | 'sm' | 'md' | 'lg' | 'xl'>; label?: string }) {
  const logo = LOGOS[providerKey]
  const dims = SIZES[size]
  let content: React.ReactNode
  if (logo && 'brand' in logo) {
    content = (
      <svg role="img" viewBox="0 0 24 24" width={dims.icon - 2} height={dims.icon - 2} fill={brandColor(logo.brand.hex)} aria-hidden={label ? undefined : true}>
        {label && <title>{label}</title>}
        <path d={logo.brand.path} />
      </svg>
    )
  } else {
    const IconComponent = logo?.icon ?? KIND_FALLBACK[kind ?? ''] ?? IconPlug
    content = <IconComponent size={dims.icon} stroke={1.6} color={logo?.color ?? 'currentColor'} aria-label={label} />
  }
  return (
    <ThemeIcon variant="default" size={dims.box} radius="md" style={{ flexShrink: 0 }}>
      {content}
    </ThemeIcon>
  )
}
