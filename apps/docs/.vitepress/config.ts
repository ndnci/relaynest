import { defineConfig } from 'vitepress'
import { getRelaynestVersion } from './lib/version'

const version = getRelaynestVersion()
const repo = 'https://github.com/ndnci/relaynest'
const base = process.env.DOCS_BASE ?? '/relaynest/'

export default defineConfig({
  title: 'Relaynest',
  description: 'Self-hostable, provider-agnostic email infrastructure: domains, addresses, mailboxes, SMTP, MCP and an AI assistant.',
  lang: 'en-US',
  base,
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['link', { rel: 'icon', type: 'image/png', href: `${base}icon.png` }],
    ['meta', { name: 'theme-color', content: '#3563d6' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'Relaynest documentation' }],
    ['meta', { property: 'og:description', content: 'Self-hostable, provider-agnostic email infrastructure.' }],
  ],
  themeConfig: {
    logo: { light: '/mark-light.png', dark: '/mark-dark.png', alt: 'Relaynest' },
    siteTitle: 'Relaynest',
    nav: [
      { text: 'Guide', link: '/guide/introduction', activeMatch: '/guide/' },
      { text: 'Deploy', link: '/deploy/production', activeMatch: '/deploy/' },
      { text: 'Reference', link: '/reference/configuration', activeMatch: '/reference/' },
      {
        text: `v${version}`,
        items: [
          { text: 'Changelog', link: `${repo}/blob/main/CHANGELOG.md` },
          { text: 'Contributing', link: `${repo}/blob/main/CONTRIBUTING.md` },
          { text: 'Security policy', link: `${repo}/blob/main/SECURITY.md` },
        ],
      },
    ],
    sidebar: {
      '/': [
        {
          text: 'Getting started',
          items: [
            { text: 'Introduction', link: '/guide/introduction' },
            { text: 'Installation', link: '/guide/installation' },
            { text: 'Quick start', link: '/guide/quick-start' },
            { text: 'Quick actions', link: '/guide/quick-actions' },
          ],
        },
        {
          text: 'Guides',
          items: [
            { text: 'Providers', link: '/guide/providers' },
            { text: 'Domains and DNS', link: '/guide/domains' },
            { text: 'Email addresses', link: '/guide/addresses' },
            { text: 'Mailboxes and IMAP', link: '/guide/mailboxes' },
            { text: 'Inbox', link: '/guide/inbox' },
            { text: 'SMTP credentials', link: '/guide/smtp' },
            { text: 'Storage and retention', link: '/guide/storage' },
            { text: 'Team and access', link: '/guide/team' },
            { text: 'MCP server', link: '/guide/mcp' },
            { text: 'AI assistant', link: '/guide/ai-assistant' },
          ],
        },
        {
          text: 'Amazon SES',
          collapsed: true,
          items: [
            { text: 'Domain setup', link: '/guide/aws-ses' },
            { text: 'IAM policies', link: '/guide/aws-iam' },
          ],
        },
        {
          text: 'Deploy',
          items: [
            { text: 'Production', link: '/deploy/production' },
            { text: 'Docker', link: '/deploy/docker' },
            { text: 'Without the web interface', link: '/deploy/headless' },
            { text: 'Backup and recovery', link: '/deploy/backup-recovery' },
          ],
        },
        {
          text: 'Reference',
          items: [
            { text: 'Configuration', link: '/reference/configuration' },
            { text: 'REST API', link: '/reference/api' },
            { text: 'Architecture', link: '/reference/architecture' },
            { text: 'Troubleshooting', link: '/reference/troubleshooting' },
          ],
        },
      ],
    },
    outline: { level: [2, 3] },
    editLink: { pattern: `${repo}/edit/main/apps/docs/:path`, text: 'Edit this page on GitHub' },
    socialLinks: [{ icon: 'github', link: repo }],
    footer: { message: 'Released under the MIT License.', copyright: 'Copyright © 2026-present Relaynest contributors' },
    search: { provider: 'local' },
  },
  // Local URLs are examples for a running instance, not pages of this site.
  ignoreDeadLinks: [/^https?:\/\/localhost/],
  markdown: {
    theme: { light: 'github-light', dark: 'github-dark' },
  },
})
