import type { LLMConfig, LLMProviderInterface } from '@inkess/memory-core'
import { AnthropicProvider } from './anthropic.js'
import { OpenAIProvider } from './openai.js'
import { CustomProvider } from './custom.js'

export function createLLMProvider(config: LLMConfig): LLMProviderInterface {
  const apiKey = config.apiKey ?? ''

  switch (config.provider) {
    case 'anthropic':
      if (!apiKey) {
        throw new Error('Anthropic provider requires an apiKey')
      }
      return new AnthropicProvider(apiKey, config.model)

    case 'openai':
      if (!apiKey) {
        throw new Error('OpenAI provider requires an apiKey')
      }
      return new OpenAIProvider(apiKey, config.model)

    case 'custom':
      if (!config.baseURL) {
        throw new Error('Custom provider requires a baseURL')
      }
      return new CustomProvider(
        config.baseURL,
        apiKey,
        config.model
      )

    default:
      throw new Error(`Unknown LLM provider: ${config.provider as string}`)
  }
}

export { AnthropicProvider } from './anthropic.js'
export { OpenAIProvider } from './openai.js'
export { CustomProvider } from './custom.js'
export type { LLMProviderInterface, GenerateOptions, LLMConfig, LLMProviderType } from './provider.js'
