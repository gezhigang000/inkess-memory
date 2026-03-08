import { describe, it, expect } from 'vitest'
import { createLLMProvider, AnthropicProvider, OpenAIProvider, CustomProvider } from './index.js'

describe('createLLMProvider', () => {
  it('should throw for anthropic without apiKey', () => {
    expect(() => createLLMProvider({ provider: 'anthropic' })).toThrow('apiKey')
  })

  it('should throw for openai without apiKey', () => {
    expect(() => createLLMProvider({ provider: 'openai' })).toThrow('apiKey')
  })

  it('should throw for custom without baseURL', () => {
    expect(() => createLLMProvider({ provider: 'custom' })).toThrow('baseURL')
  })

  it('should create CustomProvider with baseURL', () => {
    const provider = createLLMProvider({ provider: 'custom', baseURL: 'http://localhost:8080' })
    expect(provider).toBeInstanceOf(CustomProvider)
  })

  it('should create AnthropicProvider with apiKey', () => {
    const provider = createLLMProvider({ provider: 'anthropic', apiKey: 'test-key' })
    expect(provider).toBeInstanceOf(AnthropicProvider)
  })

  it('should create OpenAIProvider with apiKey', () => {
    const provider = createLLMProvider({ provider: 'openai', apiKey: 'test-key' })
    expect(provider).toBeInstanceOf(OpenAIProvider)
  })

  it('should throw for unknown provider', () => {
    expect(() => createLLMProvider({ provider: 'unknown' as any })).toThrow('Unknown')
  })
})
