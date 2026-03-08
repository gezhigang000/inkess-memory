import type {
  GenerateOptions,
  LLMProviderInterface,
} from '@inkess/memory-core'

export class AnthropicProvider implements LLMProviderInterface {
  private apiKey: string
  private model: string
  private client: any = null

  constructor(apiKey: string, model = 'claude-sonnet-4-20250514') {
    this.apiKey = apiKey
    this.model = model
  }

  private async getClient(): Promise<any> {
    if (this.client) return this.client

    try {
      // @ts-expect-error — optional peer dependency, loaded dynamically at runtime
      const module = await import('@anthropic-ai/sdk')
      const Anthropic = module.default ?? module.Anthropic
      this.client = new Anthropic({ apiKey: this.apiKey })
      return this.client
    } catch {
      throw new Error(
        'Failed to import @anthropic-ai/sdk. Install it with: npm install @anthropic-ai/sdk'
      )
    }
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const client = await this.getClient()
    const messages: Array<{ role: string; content: string }> = [
      { role: 'user', content: prompt },
    ]

    const params: Record<string, unknown> = {
      model: this.model,
      max_tokens: options?.maxTokens ?? 4096,
      messages,
    }

    if (options?.temperature !== undefined) {
      params.temperature = options.temperature
    }
    if (options?.systemPrompt) {
      params.system = options.systemPrompt
    }

    const response = await client.messages.create(params)
    const textBlock = response.content.find(
      (block: any) => block.type === 'text'
    )
    return textBlock?.text ?? ''
  }

  async generateJSON<T>(
    prompt: string,
    schema: Record<string, any>,
    options?: GenerateOptions
  ): Promise<T> {
    const client = await this.getClient()
    const messages: Array<{ role: string; content: string }> = [
      { role: 'user', content: prompt },
    ]

    const tool = {
      name: 'structured_output',
      description: 'Return structured data matching the schema',
      input_schema: schema,
    }

    const params: Record<string, unknown> = {
      model: this.model,
      max_tokens: options?.maxTokens ?? 4096,
      messages,
      tools: [tool],
      tool_choice: { type: 'tool', name: 'structured_output' },
    }

    if (options?.temperature !== undefined) {
      params.temperature = options.temperature
    }
    if (options?.systemPrompt) {
      params.system = options.systemPrompt
    }

    const response = await client.messages.create(params)
    const toolBlock = response.content.find(
      (block: any) => block.type === 'tool_use'
    )

    if (!toolBlock) {
      throw new Error('Anthropic did not return a tool_use block')
    }

    return toolBlock.input as T
  }
}
