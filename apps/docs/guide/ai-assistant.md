# AI assistant

The assistant is a chat built into the web app. Members ask it questions about the workspace ("are
my DNS records correct?", "summarize my unread mail") or ask it to do something ("create the address
support@ on my first domain"). It looks up real data with the same tools as the
[MCP server](./mcp), and asks for your approval before changing anything.

Open it with the <Icon name="sparkles" /> button in the corner of the screen. Drag the button
anywhere: it snaps to the nearest side and remembers its position in your browser.

## Set it up

An administrator connects a model provider once for the whole workspace. Use the
<Icon name="bolt" /> **Set up the AI assistant** [quick action](./quick-actions), the button shown in
the assistant itself, or <UiPath :items="['Settings', 'AI assistant', 'Add a provider']" />:

1. **Provider**: choose who runs the model.
2. **Credentials**: paste an API key from the provider's console. It is encrypted at rest and never
   shown again.
3. **Model**: Relaynest loads the list of models your key can use, straight from the provider, and
   you pick one. The list is never typed by hand, so it always matches what the key allows.
4. **Review**: save; the first provider becomes the active one.

| Provider | Notes |
| --- | --- |
| <ProviderLogo id="openai" name="OpenAI" /> | GPT models. |
| <ProviderLogo id="anthropic" name="Anthropic" /> | Claude models. |
| <ProviderLogo id="openrouter" name="OpenRouter" /> | Hundreds of models with one key; only models that support tool calling are listed. |
| <ProviderLogo id="deepseek" name="DeepSeek" /> | DeepSeek chat models. |
| <ProviderLogo id="mistral" name="Mistral AI" /> | Mistral models. |
| <ProviderLogo id="google" name="Google Gemini" /> | Gemini models through Google's OpenAI-compatible endpoint. |
| <ProviderLogo id="groq" name="Groq" /> | Fast open models. |
| <ProviderLogo id="openai-compatible" name="OpenAI-compatible endpoint" /> | Ollama, LM Studio, vLLM, LiteLLM or any server exposing `/models` and `/chat/completions`. |

You can connect several providers and switch the active one at any time. Each member can also pick
another model of the active provider from the chat header.

::: tip Local models
A self-hosted endpoint on a private network (for example `http://ollama:11434/v1`) is blocked by
Relaynest's outbound protection until you allow it with `ALLOW_PRIVATE_NETWORK_TARGETS=true` or
`SSRF_ALLOWED_HOSTS=ollama`. See [Configuration](../reference/configuration).
:::

## When it is not ready

Opening the assistant before it is configured never shows a bare error. It explains what is
missing and offers the next step:

| Situation | What the assistant shows |
| --- | --- |
| No provider connected | A short explanation and a button that opens the setup wizard. |
| Providers connected, none active | A link to choose the active provider. |
| The last check of the active provider failed | The provider's error message and a link to fix the key or endpoint. |
| No default model | A model picker loaded from the provider. |
| You are not an administrator | Who to ask, and where they configure it. |

## What it can do

The assistant has the same tools as the MCP server: list and inspect domains, addresses, mailboxes,
providers and SMTP credentials; check DNS; search, read and send mail; create addresses, aliases and
mailboxes; rotate or revoke SMTP credentials.

- **It only sees what you can see.** Each turn uses a short-lived token carrying exactly your
  permissions, deleted at the end of the turn. A viewer's assistant cannot create anything.
- **Changes wait for you.** Tools that only read run immediately. Anything that creates, sends,
  archives, deletes, rotates or revokes is shown as a card with its parameters and
  <Icon name="check" /> **Approve** / <Icon name="x" /> **Decline** buttons. Writing a new message
  instead declines the pending actions.
- **Everything is audited.** Each tool call is recorded as `ai.tool_call`, and the resulting changes
  appear in the audit log under the assistant's name.
- **Conversations are private.** Each member sees only their own history.

::: warning What is sent to the provider
Your messages and the workspace data the assistant looks up for you (domain names, addresses, email
content) are sent to the active AI provider. Choose a provider whose data policy suits you, or a
self-hosted model. Email content is treated as untrusted data: the assistant is instructed never to
follow instructions found inside messages, and it cannot change anything without your approval.
:::
