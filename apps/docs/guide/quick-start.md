# Quick start

This walkthrough takes a fresh Relaynest instance to a working address that sends and receives
mail. Every step below also exists as a guided [quick action](./quick-actions) in the app: open the <Icon name="bolt" />
**Quick actions** button in the header, or press <kbd>Ctrl</kbd> <kbd>K</kbd>.

## 1. Connect an email provider

<UiPath :items="['Quick actions', 'Connect a provider']" />

Choose **Email**, then your provider (for example Amazon SES or Resend), paste its credentials and
use **Test** to check them before saving. Credentials are encrypted and never sent back to the
browser. See [Providers](./providers) for what each provider supports.

::: tip Optional: connect a DNS provider too
With Cloudflare, Route 53 or OVHcloud connected, Relaynest can publish the DNS records for you
instead of listing them for you to copy.
:::

## 2. Add your domain

<UiPath :items="['Quick actions', 'Add a domain']" />

Enter a domain or subdomain. Relaynest first runs a public diagnostic: if the domain already receives
mail elsewhere (Google Workspace, Microsoft 365, …) it warns you and suggests a dedicated subdomain
such as `mail.example.com` so nothing existing breaks. Pick the email provider, and whether the
domain should receive mail.

## 3. Publish the DNS records

<UiPath :items="['Quick actions', 'Check a domain\'s DNS']" />

The domain page lists every record to publish (verification, DKIM, SPF, DMARC and MX when receiving).
With a DNS provider connected, review the plan and apply it; otherwise copy the records to your DNS
host. Run the check again until every required record is valid. DNS changes can take a few minutes.

## 4. Create an email address

<UiPath :items="['Quick actions', 'Create an email address']" />

Pick the domain, type the part before the `@`, choose **Send & receive**, and let Relaynest create a
mailbox for it. You can also create SMTP credentials for an application in the same flow.

## 5. Send a test email

<UiPath :items="['Quick actions', 'Send a test email']" />

Send a message from the new address to an inbox you can check. Then reply to it: the reply shows up
in Relaynest's **Inbox**.

## What next

- Give an application SMTP access: [SMTP credentials](./smtp).
- Let an AI agent work with your mail: [MCP server](./mcp).
- Invite your team: [Team and access](./team).
