import type {
  GenerateOptions,
  LLMProviderInterface,
} from '@inkess/memory-core'

export class OpenAIProvider implements LLMProviderInterface {
  private apiKey: string
  private model: string
  private client: any = null

  constructor(apiKey: string, model = 'gpt-4o') {
    this.apiKey = apiKey
    this.model = model
  }

  private async getClient(): Promise<any> {
    if (this.client) return this.client

    try {
      // @ts-expect-error — optional peer dependency, loaded dynamically at runtime
      const module = await import('openai')
      const OpenAI = module.default ?? module.OpenAI
      this.client = new OpenAI({ apiKey: this.apiKey })
      return this.client
    } catch {
      throw new Error(
        'Failed to import openai. Install it with: npm install openai'
      )
    }
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const client = await this.getClient()

    const messages: Array<{ role: string; content: string }> = []
    if (options?.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt })
    }
    messages.push({ role: 'user', content: prompt })

    const params: Record<string, unknown> = {
      model: this.model,
      messages,
    }

    if (options?.maxTokens !== undefined) {
      params.max_tokens = options.maxTokens
    }
    if (options?.temperature !== undefined) {
      params.temperature = options.temperature
    }

    const response = await client.chat.completions.create(params)
    return response.choices[0]?.message?.content ?? ''
  }

  async generateJSON<T>(
    prompt: string,
    schema: Record<string, any>,
    options?: GenerateOptions
  ): Promise<T> {
    const client = await this.getClient()

    const messages: Array<{ role: string; content: string }> = []
    if (options?.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt })
    }
    messages.push({ role: 'user', content: prompt })

    const params: Record<string, unknown> = {
      model: this.model,
      messages,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'structured_output',
          strict: true,
          schema,
        },
      },
    }

    if (options?.maxTokens !== undefined) {
      params.max_tokens = options.maxTokens
    }
    if (options?.temperature !== undefined) {
      params.temperature = options.temperature
    }

    const response = await client.chat.completions.create(params)
    const content = response.choices[0]?.message?.content ?? '{}'
    return JSON.parse(content) as T
  }
}
