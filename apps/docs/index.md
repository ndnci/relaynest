---
layout: home

hero:
  name: Relaynest
  text: Your email infrastructure, one control plane
  tagline: Self-hostable and provider-agnostic. Manage domains, addresses, mailboxes, SMTP credentials and incoming mail across the providers you choose, with guided flows, an MCP server and an AI assistant.
  image:
    light: /logo-light.png
    dark: /logo-dark.png
    alt: Relaynest

heroActions:
  - theme: brand
    text: Get started
    link: /guide/introduction
    icon: rocket
  - theme: alt
    text: Quick start
    link: /guide/quick-start
    icon: bolt
  - theme: alt
    text: View on GitHub
    link: https://github.com/ndnci/relaynest
    icon: github

featureCards:
  - icon: plug
    title: Any provider
    details: Amazon SES, Resend, Mailgun, Postmark, Brevo, Cloudflare or any SMTP server for mail; Cloudflare, Route 53 or OVHcloud for DNS; local disk or S3 for storage.
    link: /guide/providers
  - icon: world
    title: Safe domain onboarding
    details: Public DNS diagnostics, detection of existing mail services, SPF merging and dry-run DNS automation that never overwrites your records.
    link: /guide/domains
  - icon: at
    title: Addresses, not mailboxes
    details: Identities that send, receive or both, aliases, routing rules and catch-all, delivered to the mailbox of your choice.
    link: /guide/addresses
  - icon: bolt
    title: Guided quick actions
    details: Step-by-step wizards for every common task. Jump between steps freely and see at a glance what is done.
    link: /guide/quick-actions
  - icon: robot
    title: Built for AI agents
    details: An MCP server with scoped tokens, plus an in-app assistant that works with OpenAI, Anthropic, OpenRouter, DeepSeek and more.
    link: /guide/ai-assistant
  - icon: shield-lock
    title: Secure by default
    details: Envelope-encrypted secrets, scoped permissions shared by the API, MCP and SMTP, webhook signature checks and a full audit log.
    link: /reference/architecture
---
