# Inbox

The **Inbox** shows mail received by and sent from your workspace, across every mailbox.

## Finding messages

Filter by direction (received, sent or all), free text, sender, mailbox, identity and date range,
and show only unread or archived messages. Messages in the same conversation are grouped into
threads: open the thread view to read them in order.

HTML messages are sanitized and displayed in an isolated frame, so remote content cannot run scripts
or track you through the interface.

## Writing mail

The <Icon name="send" /> **Compose** button sends from any identity or alias allowed to send. You can:

- add recipients in To, Cc and Bcc,
- write plain text or HTML,
- attach files,
- schedule the message for later.

Replies and forwards keep the conversation threaded. Sending is asynchronous: a message is first
*queued*, then delivered by the worker through the identity's provider. Its status (queued, sent,
delivered, bounced, failed) updates from provider events.

## Raw messages and exports

Every message keeps its original MIME source. Download it from the message view, or export a whole
mailbox as mbox from <UiPath :items="['Mailboxes', 'Actions menu', 'Export']" />. See
[Storage and retention](./storage) for where these files live and how long they are kept.
