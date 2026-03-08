import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { InkessMemory } from './client.js'
import type { LLMProviderInterface, GenerateOptions } from '@inkess/memory-core'
import { rm } from 'node:fs/promises'

class MockLLMProvider implements LLMProviderInterface {
  async generate(_prompt: string, _options?: GenerateOptions): Promise<string> {
    return 'mock'
  }
  async generateJSON<T>(_prompt: string, _schema: Record<string, any>, _options?: GenerateOptions): Promise<T> {
    return [] as T
  }
}

describe('InkessMemory.wrap()', () => {
  let memory: InkessMemory
  const cacheDir = '.test-wrap-' + Date.now()

  beforeEach(async () => {
    memory = new InkessMemory({
      server: {
        apiKey: 'imk_test_wrap_1234567890abcdef1234567890abcdef',
        endpoint: 'http://localhost:19999',
      },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(memory as any).llm = new MockLLMProvider()
    await memory.init()
  })

  afterEach(async () => {
    await memory.close()
    await rm(cacheDir, { recursive: true, force: true })
  })

  it('should return a wrapped function that injects memories into messages', async () => {
    await memory.save({
      content: 'User is allergic to peanuts',
      type: 'fact',
      metadata: {
        entities: ['user', 'peanuts'],
        topics: ['health'],
        confidence: 0.95,
        access_count: 0,
        last_accessed: new Date().toISOString(),
        decay_score: 1.0,
      },
    })

    const calls: Array<{ messages: any[] }> = []
    const mockLLMCall = async (messages: any[]) => {
      calls.push({ messages })
      return 'I remember you are allergic to peanuts.'
    }

    const wrapped = memory.wrap(mockLLMCall)
    const result = await wrapped([
      { role: 'user', content: 'What do you know about me?' },
    ])

    expect(result).toBe('I remember you are allergic to peanuts.')
    expect(calls).toHaveLength(1)
    // Should have injected a system message with memories
    expect(calls[0].messages.length).toBeGreaterThan(1)
    expect(calls[0].messages[0].role).toBe('system')
    expect(calls[0].messages[0].content).toContain('peanuts')
  })

  it('should work without memories (no injection)', async () => {
    const mockLLMCall = async (_messages: any[]) => 'Hello!'
    const wrapped = memory.wrap(mockLLMCall)
    const result = await wrapped([{ role: 'user', content: 'Hi' }])

    expect(result).toBe('Hello!')
  })
})
