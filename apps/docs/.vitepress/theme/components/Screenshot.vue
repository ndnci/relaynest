<script setup lang="ts">
import { withBase } from 'vitepress'

// A screenshot taken in both themes: both are rendered and CSS shows the one matching the
// site's theme, so there is no flash when the page loads. Each opens full size on click.
const props = defineProps<{ name: string; alt: string; caption?: string }>()
const src = (theme: 'light' | 'dark') => withBase(`/screenshots/${props.name}-${theme}.png`)
</script>

<template>
  <figure class="rn-shot">
    <a class="rn-light-only" :href="src('light')" target="_blank" rel="noopener">
      <img :src="src('light')" :alt="`${alt}, light theme`" loading="lazy" />
    </a>
    <a class="rn-dark-only" :href="src('dark')" target="_blank" rel="noopener">
      <img :src="src('dark')" :alt="`${alt}, dark theme`" loading="lazy" />
    </a>
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
