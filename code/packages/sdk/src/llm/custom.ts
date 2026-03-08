import type {
  GenerateOptions,
  LLMProviderInterface,
} from '@inkess/memory-core'

/**
 * Custom LLM provider compatible with OpenAI API format.
 * Connects to any endpoint that implements the OpenAI chat completions API.
 */
export class CustomProvider implements LLMProviderInterface {
  private baseURL: string
  private apiKey: string
  private model: string
  private timeout: number

  constructor(
    baseURL: string,
    apiKey: string,
    model = 'default',
    timeout = 60_000
  ) {
    // Ensure no trailing slash
    this.baseURL = baseURL.replace(/\/+$/, '')
    this.apiKey = apiKey
    this.model = model
    this.timeout = timeout
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const messages: Array<{ role: string; content: string }> = []
    if (options?.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt })
    }
    messages.push({ role: 'user', content: prompt })

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
    }

    if (options?.maxTokens !== undefined) {
      body.max_tokens = options.maxTokens
    }
    if (options?.temperature !== undefined) {
      body.temperature = options.temperature
    }

    const response = await this.post('/v1/chat/completions', body)
    return response.choices?.[0]?.message?.content ?? ''
  }

  async generateJSON<T>(
    prompt: string,
    schema: Record<string, any>,
    options?: GenerateOptions
  ): Promise<T> {
    const messages: Array<{ role: string; content: string }> = []
    if (options?.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt })
    }
    messages.push({
      role: 'user',
      content: `${prompt}\n\nRespond with valid JSON matching this schema:\n${JSON.stringify(schema, null, 2)}`,
    })

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      response_format: { type: 'json_object' },
    }

    if (options?.maxTokens !== undefined) {
      body.max_tokens = options.maxTokens
    }
    if (options?.temperature !== undefined) {
      body.temperature = options.temperature
    }

    const response = await this.post('/v1/chat/completions', body)
    const content = response.choices?.[0]?.message?.content ?? '{}'
    return JSON.parse(content) as T
  }

  private async post(path: string, body: unknown): Promise<any> {
    const url = `${this.baseURL}${path}`
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeout),
    })

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(
        `Custom LLM request failed: ${response.status} ${response.statusText} — ${text}`
      )
    }

    return response.json()
  }
}
