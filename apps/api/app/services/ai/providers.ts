import { guardedFetch } from '#services/ssrf'
import { ApiError } from '#services/api_error'

/**
 * AI model providers usable by the in-app assistant. Two wire protocols cover all of them: the
 * OpenAI-compatible Chat Completions API (OpenAI, OpenRouter, DeepSeek, Mistral, Gemini, Groq and
 * local servers) and Anthropic's Messages API. Requests go through the SSRF-guarded fetch.
 */
export interface AiProviderDefinition {
  key: string
  displayName: string
  protocol: 'openai' | 'anthropic'
  defaultBaseUrl: string | null
  /** True when the user must enter the base URL (self-hosted or custom endpoints). */
  baseUrlRequired: boolean
  apiKeyRequired: boolean
  /** Where users create an API key. */
  keyUrl: string | null
  docsUrl: string
  /** Whether the endpoint accepts `stream_options.include_usage`. */
  streamUsage?: boolean
}

export const AI_PROVIDERS: AiProviderDefinition[] = [
  {
    key: 'openai',
    displayName: 'OpenAI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/models',
    streamUsage: true,
  },
  {
    key: 'anthropic',
    displayName: 'Anthropic',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/docs/about-claude/models',
  },
  {
    key: 'openrouter',
    displayName: 'OpenRouter',
    protocol: 'openai',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/models',
    streamUsage: true,
  },
  {
    key: 'deepseek',
    displayName: 'DeepSeek',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com',
    streamUsage: true,
  },
  {
    key: 'mistral',
    displayName: 'Mistral AI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://console.mistral.ai/api-keys',
    docsUrl: 'https://docs.mistral.ai/getting-started/models/',
  },
  {
    key: 'google',
    displayName: 'Google Gemini',
    protocol: 'openai',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/models',
  },
  {
    key: 'groq',
    displayName: 'Groq',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    baseUrlRequired: false,
    apiKeyRequired: true,
    keyUrl: 'https://console.groq.com/keys',
    docsUrl: 'https://console.groq.com/docs/models',
    streamUsage: true,
  },
  {
    key: 'openai-compatible',
    displayName: 'OpenAI-compatible endpoint',
    protocol: 'openai',
    defaultBaseUrl: null,
    baseUrlRequired: true,
    apiKeyRequired: false,
    keyUrl: null,
    docsUrl: 'https://platform.openai.com/docs/api-reference/chat',
  },
]

export function aiProviderDefinition(key: string): AiProviderDefinition {
  const def = AI_PROVIDERS.find((p) => p.key === key)
  if (!def) throw new ApiError('ai_provider_unknown', 422, { provider: key })
  return def
}

export interface AiEndpoint {
  def: AiProviderDefinition
  baseUrl: string
  apiKey: string | null
}

export interface AiModel {
  id: string
  label: string
}

export interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

export type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string; isError?: boolean }

export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ChatResult {
  text: string
  toolCalls: ToolCall[]
  usage: { inputTokens?: number; outputTokens?: number }
}

const TIMEOUT_MS = 120_000

function url(endpoint: AiEndpoint, path: string) {
  return `${endpoint.baseUrl.replace(/\/+$/, '')}${path}`
}

function headers(endpoint: AiEndpoint): Record<string, string> {
  if (endpoint.def.protocol === 'anthropic') {
    return {
      'x-api-key': endpoint.apiKey ?? '',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    }
  }
  return {
    'content-type': 'application/json',
    ...(endpoint.apiKey ? { authorization: `Bearer ${endpoint.apiKey}` } : {}),
    ...(endpoint.def.key === 'openrouter' ? { 'x-title': 'Relaynest' } : {}),
  }
}

/** Maps a provider error response to a stable API error with the provider's own message. */
async function providerError(response: Response): Promise<ApiError> {
  let message = `HTTP ${response.status}`
  try {
    const body = (await response.json()) as {
      error?: { message?: string } | string
      message?: string
    }
    const detail =
      typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message)
    if (detail) message = detail.slice(0, 500)
  } catch {
    // Non-JSON error body: keep the status line.
  }
  if (response.status === 401 || response.status === 403)
    return new ApiError('ai_provider_auth_failed', 400, { message })
  if (response.status === 404) return new ApiError('ai_model_unavailable', 400, { message })
  if (response.status === 429) return new ApiError('ai_provider_rate_limited', 429, { message })
  return new ApiError('ai_provider_error', 502, { message })
}

async function request(endpoint: AiEndpoint, path: string, init: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await guardedFetch(url(endpoint, path), {
      ...init,
      headers: headers(endpoint),
      signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new ApiError('ai_provider_unreachable', 502, {
      message: error instanceof Error ? error.message : String(error),
    })
  }
  if (!response.ok) throw await providerError(response)
  return response
}

const NOT_CHAT =
  /(embed|embedding|whisper|tts|transcribe|audio|realtime|image|dall-e|moderation|guard|rerank|search|aqa|imagen|veo|computer-use|instruct)/i

/** Lists the chat models available to this key, straight from the provider. */
export async function listModels(endpoint: AiEndpoint): Promise<AiModel[]> {
  if (endpoint.def.protocol === 'anthropic') {
    const response = await request(endpoint, '/models?limit=1000', { method: 'GET' })
    const body = (await response.json()) as { data?: Array<{ id: string; display_name?: string }> }
    // Anthropic returns the newest models first; keep that order.
    return (body.data ?? []).map((m) => ({ id: m.id, label: m.display_name ?? m.id }))
  }
  const response = await request(endpoint, '/models', { method: 'GET' })
  const body = (await response.json()) as {
    data?: Array<{ id: string; name?: string; supported_parameters?: string[] }>
  }
  let models = (body.data ?? []).map((m) => ({ ...m, id: m.id.replace(/^models\//, '') }))
  if (endpoint.def.key === 'openrouter') {
    // The assistant relies on tool calling; OpenRouter tells us which models support it.
    models = models.filter(
      (m) => !m.supported_parameters || m.supported_parameters.includes('tools')
    )
  } else {
    models = models.filter((m) => !NOT_CHAT.test(m.id))
    if (endpoint.def.key === 'openai')
      models = models.filter((m) => /^(gpt|o\d|chatgpt)/.test(m.id))
    if (endpoint.def.key === 'google') models = models.filter((m) => /gemini|gemma/.test(m.id))
  }
  return models
    .map((m) => ({ id: m.id, label: m.name ?? m.id }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** Yields the `data:` payloads of a server-sent event stream. */
async function* sseData(response: Response): AsyncGenerator<string> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let index: number
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '')
      buffer = buffer.slice(index + 1)
      if (line.startsWith('data:')) yield line.slice(5).trimStart()
    }
  }
  if (buffer.startsWith('data:')) yield buffer.slice(5).trimStart()
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {}
  try {
    const value = JSON.parse(raw) as unknown
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    return { _invalidJson: raw.slice(0, 2000) }
  }
}

interface StreamOptions {
  endpoint: AiEndpoint
  model: string
  system: string
  messages: ChatMessage[]
  tools: ToolSpec[]
  signal: AbortSignal
  onText: (delta: string) => void
}

async function streamOpenAi(o: StreamOptions): Promise<ChatResult> {
  const messages = [
    { role: 'system', content: o.system },
    ...o.messages.map((m) => {
      if (m.role === 'assistant') {
        return {
          role: 'assistant',
          content: m.content || null,
          ...(m.toolCalls?.length
            ? {
                tool_calls: m.toolCalls.map((c) => ({
                  id: c.id,
                  type: 'function',
                  function: { name: c.name, arguments: JSON.stringify(c.args) },
                })),
              }
            : {}),
        }
      }
      if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
      return { role: 'user', content: m.content }
    }),
  ]
  const response = await request(o.endpoint, '/chat/completions', {
    method: 'POST',
    signal: o.signal,
    body: JSON.stringify({
      model: o.model,
      stream: true,
      messages,
      ...(o.tools.length ? { tools: o.tools.map((t) => ({ type: 'function', function: t })) } : {}),
      ...(o.endpoint.def.streamUsage ? { stream_options: { include_usage: true } } : {}),
    }),
  })
  let text = ''
  const calls = new Map<number, { id: string; name: string; args: string }>()
  const usage: ChatResult['usage'] = {}
  for await (const data of sseData(response)) {
    if (data === '[DONE]') break
    let chunk: {
      choices?: Array<{
        delta?: {
          content?: string | null
          tool_calls?: Array<{
            index?: number
            id?: string
            function?: { name?: string; arguments?: string }
          }>
        }
      }>
      usage?: { prompt_tokens?: number; completion_tokens?: number }
      error?: { message?: string }
    }
    try {
      chunk = JSON.parse(data)
    } catch {
      continue
    }
    if (chunk.error)
      throw new ApiError('ai_provider_error', 502, {
        message: chunk.error.message ?? 'Unknown error',
      })
    if (chunk.usage) {
      usage.inputTokens = chunk.usage.prompt_tokens
      usage.outputTokens = chunk.usage.completion_tokens
    }
    const delta = chunk.choices?.[0]?.delta
    if (delta?.content) {
      text += delta.content
      o.onText(delta.content)
    }
    for (const call of delta?.tool_calls ?? []) {
      const index = call.index ?? calls.size
      const current = calls.get(index) ?? { id: '', name: '', args: '' }
      if (call.id) current.id = call.id
      if (call.function?.name) current.name += call.function.name
      if (call.function?.arguments) current.args += call.function.arguments
      calls.set(index, current)
    }
  }
  const toolCalls = [...calls.values()]
    .filter((c) => c.name)
    .map((c, i) => ({
      id: c.id || `call_${Date.now()}_${i}`,
      name: c.name,
      args: parseArgs(c.args),
    }))
  return { text, toolCalls, usage }
}

type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }

/** Anthropic expects alternating roles and tool results inside user turns. */
function anthropicMessages(messages: ChatMessage[]) {
  const out: Array<{ role: 'user' | 'assistant'; content: AnthropicBlock[] }> = []
  for (const m of messages) {
    let role: 'user' | 'assistant'
    let blocks: AnthropicBlock[]
    if (m.role === 'assistant') {
      role = 'assistant'
      blocks = [
        ...(m.content ? [{ type: 'text' as const, text: m.content }] : []),
        ...(m.toolCalls ?? []).map((c) => ({
          type: 'tool_use' as const,
          id: c.id,
          name: c.name,
          input: c.args,
        })),
      ]
    } else if (m.role === 'tool') {
      role = 'user'
      blocks = [
        {
          type: 'tool_result',
          tool_use_id: m.toolCallId,
          content: m.content,
          ...(m.isError ? { is_error: true } : {}),
        },
      ]
    } else {
      role = 'user'
      blocks = [{ type: 'text', text: m.content }]
    }
    if (blocks.length === 0) continue
    const last = out.at(-1)
    if (last && last.role === role) last.content.push(...blocks)
    else out.push({ role, content: blocks })
  }
  return out
}

async function streamAnthropic(o: StreamOptions): Promise<ChatResult> {
  const response = await request(o.endpoint, '/messages', {
    method: 'POST',
    signal: o.signal,
    body: JSON.stringify({
      model: o.model,
      max_tokens: 4096,
      stream: true,
      system: o.system,
      messages: anthropicMessages(o.messages),
      ...(o.tools.length
        ? {
            tools: o.tools.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.parameters,
            })),
          }
        : {}),
    }),
  })
  let text = ''
  const blocks = new Map<number, { id: string; name: string; json: string }>()
  const usage: ChatResult['usage'] = {}
  for await (const data of sseData(response)) {
    let event: {
      type?: string
      index?: number
      content_block?: { type: string; id?: string; name?: string }
      delta?: { type?: string; text?: string; partial_json?: string }
      message?: { usage?: { input_tokens?: number } }
      usage?: { output_tokens?: number }
      error?: { message?: string }
    }
    try {
      event = JSON.parse(data)
    } catch {
      continue
    }
    if (event.type === 'error')
      throw new ApiError('ai_provider_error', 502, {
        message: event.error?.message ?? 'Unknown error',
      })
    if (event.type === 'message_start') usage.inputTokens = event.message?.usage?.input_tokens
    if (event.type === 'message_delta') usage.outputTokens = event.usage?.output_tokens
    if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
      blocks.set(event.index ?? blocks.size, {
        id: event.content_block.id ?? '',
        name: event.content_block.name ?? '',
        json: '',
      })
    }
    if (event.type === 'content_block_delta') {
      if (event.delta?.type === 'text_delta' && event.delta.text) {
        text += event.delta.text
        o.onText(event.delta.text)
      } else if (event.delta?.type === 'input_json_delta') {
        const block = blocks.get(event.index ?? -1)
        if (block) block.json += event.delta.partial_json ?? ''
      }
    }
  }
  const toolCalls = [...blocks.values()].map((b) => ({
    id: b.id,
    name: b.name,
    args: parseArgs(b.json),
  }))
  return { text, toolCalls, usage }
}

/** Streams one model turn: text deltas through `onText`, tool calls in the result. */
export function streamChat(options: StreamOptions): Promise<ChatResult> {
  return options.endpoint.def.protocol === 'anthropic'
    ? streamAnthropic(options)
    : streamOpenAi(options)
}
