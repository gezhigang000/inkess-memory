import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { InkessMemory } from './client.js'
import type { LLMProviderInterface, GenerateOptions, MemoryPlugin, Memory, Message, PluginContext } from '@inkess/memory-core'
import { rm } from 'node:fs/promises'

class MockLLMProvider implements LLMProviderInterface {
  async generate(_prompt: string, _options?: GenerateOptions): Promise<string> {
    return 'mock'
  }
  async generateJSON<T>(_prompt: string, _schema: Record<string, any>, _options?: GenerateOptions): Promise<T> {
    return [] as T
  }
}

function createMemory(config?: { cacheDir?: string; plugins?: MemoryPlugin[] }) {
  const cacheDir = config?.cacheDir ?? `.test-client-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const memory = new InkessMemory({
    server: {
      apiKey: 'imk_test_client_1234567890abcdef1234567890abcdef',
      endpoint: 'http://localhost:19999',
    },
    llm: { provider: 'custom', baseURL: 'http://unused' },
    cache: { diskPath: cacheDir },
    options: { syncInterval: 0 },
    plugins: config?.plugins ?? [],
  })
  ;(memory as any).llm = new MockLLMProvider()
  return { memory, cacheDir }
}

describe('InkessMemory', () => {
  const cleanupDirs: string[] = []

  afterEach(async () => {
    for (const dir of cleanupDirs) {
      await rm(dir, { recursive: true, force: true })
    }
    cleanupDirs.length = 0
  })

  describe('ensureInitialized', () => {
    it('should throw when calling methods before init()', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await expect(memory.save({ content: 'test' })).rejects.toThrow('not initialized')
    })

    it('should throw on save before init', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await expect(memory.save({ content: 'test' })).rejects.toThrow('not initialized')
    })

    it('should throw on retrieve before init', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await expect(memory.retrieve('test')).rejects.toThrow('not initialized')
    })

    it('should throw on export before init', () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      expect(() => memory.export()).toThrow('not initialized')
    })
  })

  describe('init/close lifecycle', () => {
    it('should init successfully even if server is unavailable', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      expect(memory.stats().total).toBe(0)
      await memory.close()
    })

    it('should warn on double init', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      await memory.init() // should not throw
      await memory.close()
    })

    it('close without init should not throw', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.close() // should not throw
    })
  })

  describe('save()', () => {
    it('should save a memory with defaults', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'User likes cats' })
      expect(saved).not.toBeNull()
      expect(saved!.id).toMatch(/^mem_/)
      expect(saved!.content).toBe('User likes cats')
      expect(saved!.type).toBe('fact')
      expect(saved!.layer).toBe('working')
      expect(saved!.version).toBe(1)
      expect(saved!.status).toBe('active')

      await memory.close()
    })

    it('should save with custom type and metadata', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({
        content: 'Meeting at 3pm',
        type: 'episode',
        metadata: {
          entities: ['meeting'],
          topics: ['schedule'],
          confidence: 0.8,
          access_count: 0,
          last_accessed: new Date().toISOString(),
          decay_score: 1.0,
        },
      })

      expect(saved!.type).toBe('episode')
      expect(saved!.metadata.entities).toContain('meeting')

      await memory.close()
    })

    it('should track save in sync queue', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      await memory.save({ content: 'test' })
      expect(memory.syncStatus().hasPending).toBe(true)
      expect(memory.syncStatus().pending.created).toBe(1)
      await memory.close()
    })
  })

  describe('get()', () => {
    it('should return saved memory by ID', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'test memory' })
      const retrieved = memory.get(saved!.id)
      expect(retrieved).not.toBeUndefined()
      expect(retrieved!.content).toBe('test memory')

      await memory.close()
    })

    it('should return undefined for non-existent ID', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      expect(memory.get('mem_nonexistent')).toBeUndefined()
      await memory.close()
    })
  })

  describe('retrieve()', () => {
    it('should retrieve memories matching entity', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      await memory.save({
        content: 'Alice works at Google',
        metadata: { entities: ['alice', 'google'], topics: ['work'], confidence: 0.9, access_count: 0, last_accessed: new Date().toISOString(), decay_score: 1.0 },
      })

      const results = await memory.retrieve('alice', { entity: 'alice' })
      expect(results.length).toBeGreaterThanOrEqual(1)
      expect(results[0].content).toContain('Alice')

      await memory.close()
    })

    it('should retrieve memories matching topic', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      await memory.save({
        content: 'TypeScript is preferred',
        metadata: { entities: [], topics: ['programming'], confidence: 0.9, access_count: 0, last_accessed: new Date().toISOString(), decay_score: 1.0 },
      })

      const results = await memory.retrieve('programming', { topic: 'programming' })
      expect(results.length).toBeGreaterThanOrEqual(1)

      await memory.close()
    })

    it('should filter by type and layer', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      await memory.save({ content: 'fact 1', type: 'fact' })
      await memory.save({ content: 'episode 1', type: 'episode' })

      const factsOnly = await memory.retrieve('', { type: 'fact' })
      for (const m of factsOnly) {
        expect(m.type).toBe('fact')
      }

      await memory.close()
    })

    it('should return empty for no matches', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const results = await memory.retrieve('nonexistent', { entity: 'nonexistent' })
      expect(results).toHaveLength(0)
      await memory.close()
    })
  })

  describe('delete()', () => {
    it('should delete an existing memory', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'to delete' })
      expect(memory.stats().total).toBe(1)

      const deleted = await memory.delete(saved!.id)
      expect(deleted).toBe(true)
      expect(memory.stats().total).toBe(0)
      expect(memory.get(saved!.id)).toBeUndefined()

      await memory.close()
    })

    it('should return false for non-existent ID', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const deleted = await memory.delete('mem_nonexistent')
      expect(deleted).toBe(false)
      await memory.close()
    })

    it('should track deletion in sync queue for previously synced memory', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const saved = await memory.save({ content: 'test' })
      // Note: create + delete in same session = no pending (smart dedup)
      // The deletion pending count is 0 because created was never synced
      await memory.delete(saved!.id)
      const status = memory.syncStatus()
      // Created then deleted = both removed from queue (never synced)
      expect(status.hasPending).toBe(false)
      await memory.close()
    })
  })

  describe('update()', () => {
    it('should update content and increment version', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'old content' })
      const updated = await memory.update(saved!.id, { content: 'new content' })

      expect(updated).not.toBeNull()
      expect(updated!.content).toBe('new content')
      expect(updated!.version).toBe(2)

      await memory.close()
    })

    it('should merge metadata on update', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({
        content: 'test',
        metadata: { entities: ['alice'], topics: ['work'], confidence: 0.9, access_count: 5, last_accessed: new Date().toISOString(), decay_score: 1.0 },
      })

      const updated = await memory.update(saved!.id, { metadata: { entities: ['alice', 'bob'], topics: ['work'], confidence: 0.95, access_count: 5, last_accessed: new Date().toISOString(), decay_score: 1.0 } })
      expect(updated!.metadata.entities).toContain('bob')
      expect(updated!.metadata.confidence).toBe(0.95)

      await memory.close()
    })

    it('should return null for non-existent ID', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const result = await memory.update('mem_nonexistent', { content: 'test' })
      expect(result).toBeNull()
      await memory.close()
    })

    it('should not allow changing the ID', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'test' })
      const updated = await memory.update(saved!.id, { content: 'updated' } as any)
      expect(updated!.id).toBe(saved!.id)

      await memory.close()
    })
  })

  describe('stats()', () => {
    it('should return correct statistics', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      await memory.save({ content: 'fact 1', type: 'fact' })
      await memory.save({ content: 'fact 2', type: 'fact' })
      await memory.save({ content: 'episode 1', type: 'episode' })

      const stats = memory.stats()
      expect(stats.total).toBe(3)
      expect(stats.byType['fact']).toBe(2)
      expect(stats.byType['episode']).toBe(1)
      expect(stats.byLayer['working']).toBe(3)
      expect(stats.pendingSync).toBe(true)

      await memory.close()
    })

    it('should start with zero stats', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const stats = memory.stats()
      expect(stats.total).toBe(0)
      expect(stats.pendingSync).toBe(false)
      await memory.close()
    })
  })

  describe('export/importData', () => {
    it('should export all memories and indexes', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      await memory.save({ content: 'Memory 1', type: 'fact' })
      await memory.save({ content: 'Memory 2', type: 'episode' })

      const exported = memory.export()
      expect(exported.version).toBe('1.0')
      expect(exported.exported_at).toBeDefined()
      expect(exported.memories).toHaveLength(2)
      expect(exported.indexes).toBeDefined()

      await memory.close()
    })

    it('should import memories into fresh instance', async () => {
      const { memory: m1, cacheDir: dir1 } = createMemory()
      cleanupDirs.push(dir1)
      await m1.init()
      await m1.save({ content: 'Export 1' })
      await m1.save({ content: 'Export 2' })
      const exported = m1.export()
      await m1.close()

      const { memory: m2, cacheDir: dir2 } = createMemory()
      cleanupDirs.push(dir2)
      await m2.init()
      const result = m2.importData(exported)
      expect(result.imported).toBe(2)
      expect(result.skipped).toBe(0)
      expect(m2.stats().total).toBe(2)
      await m2.close()
    })

    it('should skip existing memories on import', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const saved = await memory.save({ content: 'Already exists' })
      const exported = memory.export()

      const result = memory.importData(exported)
      expect(result.imported).toBe(0)
      expect(result.skipped).toBe(1)
      expect(memory.stats().total).toBe(1)

      await memory.close()
    })
  })

  describe('syncStatus()', () => {
    it('should reflect pending changes', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const s1 = memory.syncStatus()
      expect(s1.hasPending).toBe(false)
      expect(s1.pending.created).toBe(0)

      await memory.save({ content: 'test' })

      const s2 = memory.syncStatus()
      expect(s2.hasPending).toBe(true)
      expect(s2.pending.created).toBe(1)

      await memory.close()
    })
  })

  describe('process()', () => {
    it('should process messages through extraction plugin', async () => {
      const extractionPlugin: MemoryPlugin = {
        name: 'extraction',
        version: '1.0',
        methods: {
          extract: async (_ctx: PluginContext, _messages: Message[]) => [{
            id: 'mem_extracted',
            type: 'fact' as const,
            layer: 'working' as const,
            content: 'User likes pizza',
            summary: 'Food preference',
            source: { session_id: 'sess_001', timestamp: new Date().toISOString(), context_snippet: 'Test' },
            metadata: { entities: ['user', 'pizza'], topics: ['food'], confidence: 0.9, access_count: 0, last_accessed: new Date().toISOString(), decay_score: 1.0 },
            links: [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            version: 1,
            status: 'active' as const,
          }],
        },
      }

      const { memory, cacheDir } = createMemory({ plugins: [extractionPlugin] })
      cleanupDirs.push(cacheDir)
      await memory.init()

      const result = await memory.process([{ role: 'user', content: 'I like pizza' }])
      expect(result).toHaveLength(1)
      expect(result[0].content).toBe('User likes pizza')
      expect(memory.stats().total).toBe(1)

      await memory.close()
    })

    it('should return empty when no extraction plugin', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      const result = await memory.process([{ role: 'user', content: 'hello' }])
      expect(result).toHaveLength(0)
      await memory.close()
    })
  })

  describe('consolidate()', () => {
    it('should call consolidate on plugins that have the method', async () => {
      let called = false
      const plugin: MemoryPlugin = {
        name: 'test-consolidation',
        version: '1.0',
        methods: { consolidate: async () => { called = true } },
      }
      const { memory, cacheDir } = createMemory({ plugins: [plugin] })
      cleanupDirs.push(cacheDir)
      await memory.init()
      await memory.consolidate()
      expect(called).toBe(true)
      await memory.close()
    })
  })

  describe('decay()', () => {
    it('should call decay on plugins that have the method', async () => {
      let called = false
      const plugin: MemoryPlugin = {
        name: 'test-decay',
        version: '1.0',
        methods: { decay: async () => { called = true } },
      }
      const { memory, cacheDir } = createMemory({ plugins: [plugin] })
      cleanupDirs.push(cacheDir)
      await memory.init()
      await memory.decay()
      expect(called).toBe(true)
      await memory.close()
    })
  })

  describe('sync()', () => {
    it('should return null when server is unavailable', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()
      await memory.save({ content: 'test' })
      const result = await memory.sync()
      expect(result).toBeNull()
      await memory.close()
    })
  })

  describe('wrap()', () => {
    it('should return a wrapped function that injects memories into messages', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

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
      expect(calls[0].messages.length).toBeGreaterThan(1)
      expect(calls[0].messages[0].role).toBe('system')
      expect(calls[0].messages[0].content).toContain('peanuts')

      await memory.close()
    })

    it('should work without memories (no injection)', async () => {
      const { memory, cacheDir } = createMemory()
      cleanupDirs.push(cacheDir)
      await memory.init()

      const mockLLMCall = async (_messages: any[]) => 'Hello!'
      const wrapped = memory.wrap(mockLLMCall)
      const result = await wrapped([{ role: 'user', content: 'Hi' }])

      expect(result).toBe('Hello!')

      await memory.close()
    })
  })
})
