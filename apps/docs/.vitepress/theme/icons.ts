import type { Component } from 'vue'
import {
  IconAlertTriangle, IconApi, IconArrowRight, IconAt, IconBook, IconBolt, IconBrandDocker, IconBrandGithub, IconBucket, IconCheck, IconChevronRight,
  IconCloudUpload, IconDatabase, IconFilter, IconFolder, IconInbox, IconKey, IconLock, IconMail, IconMailForward, IconMinus, IconPlugConnected,
  IconRobot, IconRocket, IconRoute, IconServer2, IconSettings, IconShieldLock, IconSparkles, IconTerminal2, IconTools, IconUsers, IconWebhook,
  IconWorldWww, IconX, IconListDetails, IconSend, IconRadar, IconLifebuoy, IconStack2, IconPuzzle, IconClick,
} from '@tabler/icons-vue'

/** Tabler icons available to Markdown pages through `<Icon name="…" />`. */
export const ICONS: Record<string, Component> = {
  'alert-triangle': IconAlertTriangle, api: IconApi, 'arrow-right': IconArrowRight, at: IconAt, book: IconBook, bolt: IconBolt, docker: IconBrandDocker,
  github: IconBrandGithub, bucket: IconBucket, check: IconCheck, 'chevron-right': IconChevronRight, 'cloud-upload': IconCloudUpload, database: IconDatabase,
  filter: IconFilter, folder: IconFolder, inbox: IconInbox, key: IconKey, lock: IconLock, mail: IconMail, 'mail-forward': IconMailForward, minus: IconMinus,
  plug: IconPlugConnected, robot: IconRobot, rocket: IconRocket, route: IconRoute, server: IconServer2, settings: IconSettings, 'shield-lock': IconShieldLock,
  sparkles: IconSparkles, terminal: IconTerminal2, tools: IconTools, users: IconUsers, webhook: IconWebhook, world: IconWorldWww, x: IconX,
  'list-details': IconListDetails, send: IconSend, radar: IconRadar, lifebuoy: IconLifebuoy, stack: IconStack2, puzzle: IconPuzzle, click: IconClick,
}
