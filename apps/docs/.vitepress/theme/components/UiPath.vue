<script setup lang="ts">
import { IconChevronRight } from '@tabler/icons-vue'

/** A path through the Relaynest UI, e.g. Providers, then Webhooks. */
defineProps<{ items: string[] }>()
</script>

<template>
  <span class="rn-ui-path">
    <template v-for="(item, index) in items" :key="item">
      <IconChevronRight v-if="index > 0" :size="14" stroke-width="2" aria-hidden="true" />
      <span class="rn-ui-path-item">{{ item }}</span>
    </template>
  </span>
</template>
