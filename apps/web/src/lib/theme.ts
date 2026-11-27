'use client'
import { createTheme, type MantineColorsTuple } from '@mantine/core'

const nest: MantineColorsTuple = ['#eef4ff', '#dbe5ff', '#b4c8fb', '#8aa9f6', '#678ef2', '#517df0', '#4474f0', '#3563d6', '#2b58c0', '#1c4baa']

/** Relaynest design system: calm blue accent, rounded surfaces, system fonts. */
export const theme = createTheme({
  primaryColor: 'nest',
  colors: { nest },
  defaultRadius: 'md',
  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, "JetBrains Mono", Menlo, monospace',
  headings: { fontWeight: '650' },
  components: {
    Card: { defaultProps: { withBorder: true, radius: 'lg', padding: 'lg' } },
    Paper: { defaultProps: { radius: 'lg' } },
    Button: { defaultProps: { radius: 'md' } },
    Badge: { defaultProps: { radius: 'sm', variant: 'light' } },
    Modal: { defaultProps: { radius: 'lg', centered: true } },
    TextInput: { defaultProps: { radius: 'md' } },
  },
})
