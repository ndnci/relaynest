<script setup lang="ts">
import { computed, type Component } from 'vue'
import {
  IconApi, IconBolt, IconBrandAws, IconBrandCloudflare, IconBrandMailgun, IconBrandOpenai, IconBucket, IconFolder, IconInbox, IconListDetails,
  IconMailForward, IconMailbox, IconPlug, IconServer2, IconWebhook,
} from '@tabler/icons-vue'
import { siAnthropic, siBrevo, siDeepseek, siGooglegemini, siMistralai, siOpenrouter, siOvh, siResend, type SimpleIcon } from 'simple-icons'

type Logo = { icon: Component; color?: string } | { brand: SimpleIcon }

const LOGOS: Record<string, Logo> = {
  'aws-ses': { icon: IconBrandAws, color: '#FF9900' }, resend: { brand: siResend }, mailgun: { icon: IconBrandMailgun, color: '#F06B66' },
  postmark: { icon: IconMailbox, color: '#E5B800' }, brevo: { brand: siBrevo }, cloudflare: { icon: IconBrandCloudflare, color: '#F38020' },
  'generic-smtp': { icon: IconMailForward }, 'generic-webhook': { icon: IconWebhook }, local: { icon: IconFolder }, s3: { icon: IconBrandAws, color: '#FF9900' },
  'cloudflare-r2': { icon: IconBrandCloudflare, color: '#F38020' }, 's3-compatible': { icon: IconBucket }, route53: { icon: IconBrandAws, color: '#FF9900' },
  ovh: { brand: siOvh }, manual: { icon: IconListDetails }, 'generic-imap': { icon: IconInbox }, stalwart: { icon: IconServer2 },
  openai: { icon: IconBrandOpenai }, anthropic: { brand: siAnthropic }, openrouter: { brand: siOpenrouter }, deepseek: { brand: siDeepseek },
  mistral: { brand: siMistralai }, google: { brand: siGooglegemini }, groq: { icon: IconBolt, color: '#F55036' }, 'openai-compatible': { icon: IconApi },
}

const props = defineProps<{ id: string; name?: string }>()
const logo = computed(() => LOGOS[props.id])
const brandFill = (hex: string) => {
  const n = Number.parseInt(hex, 16)
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luminance < 0.2 ? 'currentColor' : `#${hex}`
}
</script>

<template>
  <span class="rn-provider">
    <span class="rn-provider-logo">
      <svg v-if="logo && 'brand' in logo" viewBox="0 0 24 24" width="16" height="16" :fill="brandFill(logo.brand.hex)" aria-hidden="true"><path :d="logo.brand.path" /></svg>
      <component :is="logo && 'icon' in logo ? logo.icon : IconPlug" v-else :size="18" stroke-width="1.75" :color="logo && 'color' in logo ? logo.color : 'currentColor'" aria-hidden="true" />
    </span>
    <span v-if="name" class="rn-provider-name">{{ name }}</span>
  </span>
</template>
