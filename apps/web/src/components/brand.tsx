import { Box, Group, Text } from '@mantine/core'

/** Relaynest emblem (bird, nest and envelope), with a variant for each color scheme. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <>
      <Box component="img" src="/brand/mark-light.png" alt="" h={size} w="auto" darkHidden aria-hidden />
      <Box component="img" src="/brand/mark-dark.png" alt="" h={size} w="auto" lightHidden aria-hidden />
    </>
  )
}

/** Emblem followed by the "relaynest" wordmark, used in the header. */
export function BrandWordmark() {
  return (
    <Group gap={8} wrap="nowrap">
      <BrandMark size={28} />
      <Text fw={750} size="lg" span>
        relay<Text span c="nest.6" inherit>nest</Text>
      </Text>
    </Group>
  )
}

/** Full logo (emblem above the wordmark) for sign-in and setup pages. */
export function BrandLogo({ height = 72 }: { height?: number }) {
  return (
    <>
      <Box component="img" src="/brand/logo-light.png" alt="Relaynest" h={height} w="auto" darkHidden />
      <Box component="img" src="/brand/logo-dark.png" alt="Relaynest" h={height} w="auto" lightHidden />
    </>
  )
}
