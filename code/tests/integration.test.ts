import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createApp } from '../packages/server/src/app.js'
import { LocalStorageProvider } from '../packages/server/src/storage/local.js'
import { InkessMemory } from '../packages/sdk/src/client.js'
import { extraction } from '../packages/plugins/extraction/src/plugin.js'
import { retrieval } from '../packages/plugins/retrieval/src/plugin.js'
import { conflict } from '../packages/plugins/conflict/src/plugin.js'
import type { LLMProviderInterface, GenerateOptions } from '@inkess/memory-core'
import { rm } from 'node:fs/promises'

/**
 * Mock LLM provider for integration tests.
 * Returns deterministic extraction/retrieval/conflict results.
 */
class MockLLMProvider implements LLMProviderInterface {
  async generate(_prompt: string, _options?: GenerateOptions): Promise<string> {
    return 'mock response'
  }

  async generateJSON<T>(prompt: string, _schema: Record<string, any>, _options?: GenerateOptions): Promise<T> {
    // Extraction
    if (prompt.includes('Extract') || prompt.includes('extract') || prompt.includes('conversation')) {
      return [
        {
          content: 'User prefers TypeScript over JavaScript',
          summary: 'TypeScript preference',
          type: 'fact',
          entities: ['user', 'typescript', 'javascript'],
          topics: ['programming', 'preference'],
          confidence: 0.95,
        },
      ] as T
    }

    // Conflict detection
    if (prompt.includes('conflict') || prompt.includes('Conflict') || prompt.includes('existing')) {
      return [] as T
    }

    return [] as T
  }
}

const TEST_API_KEY = 'imk_integration_test_key_1234567890abcdef1234567890abcdef'
let TEST_DATA_DIR: string
let TEST_CACHE_DIR: string
const FAKE_ENDPOINT = 'http://inkess-test-server'

describe('SDK + Server Integration', () => {
  let storage: LocalStorageProvider
  let memory: InkessMemory
  let originalFetch: typeof globalThis.fetch

  beforeEach(async () => {
    TEST_DATA_DIR = './.test-data-integration-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
    TEST_CACHE_DIR = './.test-cache-integration-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)

    // Create server app
    storage = new LocalStorageProvider(TEST_DATA_DIR)
    const app = createApp({ storage, disableRateLimit: true })

    // Intercept global fetch to route to Hono app
    originalFetch = globalThis.fetch
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.startsWith(FAKE_ENDPOINT)) {
        const path = url.slice(FAKE_ENDPOINT.length)
        return app.request(path, {
          method: init?.method ?? 'GET',
          headers: init?.headers as Record<string, string>,
          body: init?.body as string,
        })
      }
      return originalFetch(input, init)
    }

    // Create SDK instance
    memory = new InkessMemory({
      server: {
        apiKey: TEST_API_KEY,
        endpoint: FAKE_ENDPOINT,
      },
      llm: {
        provider: 'custom',
        baseURL: 'http://unused',
      },
      cache: {
        diskPath: TEST_CACHE_DIR,
      },
      options: {
        syncInterval: 0,
      },
      plugins: [
        extraction(),
        retrieval({ maxResults: 10 }),
        conflict(),
      ],
    })

    // Use mock LLM
    ;(memory as any).llm = new MockLLMProvider()
  })

  afterEach(async () => {
    globalThis.fetch = originalFetch

    try {
      await memory.close()
    } catch {
      // Ignore close errors
    }

    await rm(TEST_DATA_DIR, { recursive: true, force: true })
    await rm(TEST_CACHE_DIR, { recursive: true, force: true })
  })

  it('should init and sync from empty server', async () => {
    await memory.init()

    const stats = memory.stats()
    expect(stats.total).toBe(0)
    expect(stats.pendingSync).toBe(false)
  })

  it('should save a memory and sync to server', async () => {
    await memory.init()

    const saved = await memory.save({
      content: 'User lives in Shanghai',
      type: 'fact',
      metadata: {
        entities: ['user', 'shanghai'],
        topics: ['location'],
        confidence: 0.9,
        access_count: 0,
        last_accessed: new Date().toISOString(),
        decay_score: 1.0,
      },
    })

    expect(saved).not.toBeNull()
    expect(saved!.id).toMatch(/^mem_/)

    // Should have pending sync
    const statusBefore = memory.syncStatus()
    expect(statusBefore.hasPending).toBe(true)

    // Sync to server
    const syncResult = await memory.sync()
    expect(syncResult).not.toBeNull()
    expect(syncResult!.pushed.created).toBe(1)

    // No more pending
    const statusAfter = memory.syncStatus()
    expect(statusAfter.hasPending).toBe(false)
  })

  it('should save memory and retrieve it from a fresh SDK instance', async () => {
    await memory.init()

    await memory.save({
      content: 'User prefers dark mode',
      type: 'fact',
      metadata: {
        entities: ['user', 'dark mode'],
        topics: ['preference', 'ui'],
        confidence: 0.95,
        access_count: 0,
        last_accessed: new Date().toISOString(),
        decay_score: 1.0,
      },
    })

    // Sync to server
    await memory.sync()
    await memory.close()

    // Create a new SDK instance (simulating a new session)
    const cacheDir2 = TEST_CACHE_DIR + '-2'
    const memory2 = new InkessMemory({
      server: {
        apiKey: TEST_API_KEY,
        endpoint: FAKE_ENDPOINT,
      },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir2 },
      options: { syncInterval: 0 },
      plugins: [retrieval({ maxResults: 10 })],
    })
    ;(memory2 as any).llm = new MockLLMProvider()

    await memory2.init()

    // The memory should be pulled from server
    const stats = memory2.stats()
    expect(stats.total).toBe(1)

    // Retrieve by entity
    const results = await memory2.retrieve('dark mode', { entity: 'dark mode' })
    expect(results.length).toBeGreaterThanOrEqual(1)
    expect(results[0].content).toBe('User prefers dark mode')

    await memory2.close()
    await rm(cacheDir2, { recursive: true, force: true })
  })

  it('should handle multiple memories with different types', async () => {
    await memory.init()

    await memory.save({ content: 'User is a software engineer', type: 'fact' })
    await memory.save({ content: 'User had a meeting about project X yesterday', type: 'episode' })
    await memory.save({ content: 'User always starts work at 9am', type: 'pattern' })

    const stats = memory.stats()
    expect(stats.total).toBe(3)
    expect(stats.byType['fact']).toBe(1)
    expect(stats.byType['episode']).toBe(1)
    expect(stats.byType['pattern']).toBe(1)

    // Sync all to server
    const result = await memory.sync()
    expect(result).not.toBeNull()
    expect(result!.pushed.created).toBe(3)
  })

  it('should delete a memory and sync deletion', async () => {
    await memory.init()

    const saved = await memory.save({ content: 'Temporary note', type: 'fact' })

    // Sync to server first
    await memory.sync()
    expect(memory.stats().total).toBe(1)

    // Delete
    const deleted = await memory.delete(saved!.id)
    expect(deleted).toBe(true)
    expect(memory.stats().total).toBe(0)

    // Sync deletion to server
    const syncResult = await memory.sync()
    expect(syncResult).not.toBeNull()
    expect(syncResult!.pushed.deleted).toBe(1)

    // Verify server has no memories via a fresh instance
    const cacheDir = TEST_CACHE_DIR + '-del'
    const memory2 = new InkessMemory({
      server: {
        apiKey: TEST_API_KEY,
        endpoint: FAKE_ENDPOINT,
      },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(memory2 as any).llm = new MockLLMProvider()

    await memory2.init()
    expect(memory2.stats().total).toBe(0)

    await memory2.close()
    await rm(cacheDir, { recursive: true, force: true })
  })

  it('should update a memory and sync update', async () => {
    await memory.init()

    const saved = await memory.save({
      content: 'User lives in Beijing',
      type: 'fact',
      metadata: {
        entities: ['user', 'beijing'],
        topics: ['location'],
        confidence: 0.9,
        access_count: 0,
        last_accessed: new Date().toISOString(),
        decay_score: 1.0,
      },
    })

    await memory.sync()

    // Update
    const updated = await memory.update(saved!.id, {
      content: 'User lives in Shanghai',
      metadata: {
        ...saved!.metadata,
        entities: ['user', 'shanghai'],
      },
    })

    expect(updated).not.toBeNull()
    expect(updated!.content).toBe('User lives in Shanghai')
    expect(updated!.version).toBe(2)

    // Sync update
    const syncResult = await memory.sync()
    expect(syncResult).not.toBeNull()
    expect(syncResult!.pushed.updated).toBe(1)

    // Verify on fresh instance
    const cacheDir = TEST_CACHE_DIR + '-upd'
    const memory2 = new InkessMemory({
      server: {
        apiKey: TEST_API_KEY,
        endpoint: FAKE_ENDPOINT,
      },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(memory2 as any).llm = new MockLLMProvider()

    await memory2.init()
    const mem = memory2.get(saved!.id)
    expect(mem?.content).toBe('User lives in Shanghai')

    await memory2.close()
    await rm(cacheDir, { recursive: true, force: true })
  })

  it('should handle server being unavailable gracefully', async () => {
    // Create SDK pointing to a non-existent server
    const cacheDir = TEST_CACHE_DIR + '-offline'
    const offlineMemory = new InkessMemory({
      server: {
        apiKey: TEST_API_KEY,
        endpoint: 'http://localhost:19999',
      },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(offlineMemory as any).llm = new MockLLMProvider()

    // init should not throw even if server is unreachable
    await offlineMemory.init()

    // Should still be able to work locally
    await offlineMemory.save({ content: 'Offline memory' })
    expect(offlineMemory.stats().total).toBe(1)

    // Sync should fail gracefully
    const syncResult = await offlineMemory.sync()
    expect(syncResult).toBeNull()

    await offlineMemory.close()
    await rm(cacheDir, { recursive: true, force: true })
  })

  it('should export and import memories', async () => {
    await memory.init()
    await memory.save({ content: 'Export test 1', type: 'fact' })
    await memory.save({ content: 'Export test 2', type: 'episode' })

    const exported = memory.export()
    expect(exported.memories).toHaveLength(2)
    expect(exported.version).toBe('1.0')

    // Create fresh instance and import
    const cacheDir = TEST_CACHE_DIR + '-export'
    const memory2 = new InkessMemory({
      server: { apiKey: TEST_API_KEY, endpoint: FAKE_ENDPOINT },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: cacheDir },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(memory2 as any).llm = new MockLLMProvider()
    await memory2.init()

    const importResult = memory2.importData(exported)
    expect(importResult.imported).toBe(2)
    expect(memory2.stats().total).toBe(2)

    await memory2.close()
    await rm(cacheDir, { recursive: true, force: true })
  })
})
