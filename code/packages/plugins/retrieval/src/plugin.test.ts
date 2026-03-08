import { describe, it, expect, beforeEach } from 'vitest'
import { retrieval } from './plugin.js'
import type { PluginContext, Memory } from '@inkess/memory-core'

describe('RetrievalPlugin', () => {
  let plugin: ReturnType<typeof retrieval>
  let mockContext: PluginContext
  let mockMemories: Memory[]

  beforeEach(() => {
    plugin = retrieval({ maxResults: 5 })

    mockMemories = [
      {
        id: 'mem_001',
        type: 'fact',
        layer: 'long-term',
        content: 'User is allergic to peanuts',
        summary: 'Peanut allergy',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'User said: I am allergic to peanuts',
        },
        metadata: {
          entities: ['user', 'peanuts'],
          topics: ['health', 'food', 'allergy'],
          confidence: 0.95,
          access_count: 0,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 0.9,
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      },
      {
        id: 'mem_002',
        type: 'fact',
        layer: 'long-term',
        content: 'User prefers dark mode',
        summary: 'UI preference',
        source: {
          session_id: 'sess_002',
          timestamp: '2026-03-07T10:00:00Z',
          context_snippet: 'User said: I prefer dark mode',
        },
        metadata: {
          entities: ['user', 'dark mode'],
          topics: ['preference', 'ui'],
          confidence: 0.9,
          access_count: 0,
          last_accessed: '2026-03-07T10:00:00Z',
          decay_score: 0.8,
        },
        links: [],
        created_at: '2026-03-07T10:00:00Z',
        updated_at: '2026-03-07T10:00:00Z',
        version: 1,
        status: 'active',
      },
    ]

    mockContext = {
      cache: {
        get: (id: string) => mockMemories.find(m => m.id === id) ?? null,
        getAll: () => mockMemories,
        getByEntity: (entity: string) =>
          mockMemories.filter(m => m.metadata.entities.includes(entity)),
        getByTopic: (topic: string) =>
          mockMemories.filter(m => m.metadata.topics.includes(topic)),
        getByType: () => [],
        getByLayer: () => [],
        set: (memory: Memory) => {
          const idx = mockMemories.findIndex(m => m.id === memory.id)
          if (idx >= 0) {
            mockMemories[idx] = memory
          } else {
            mockMemories.push(memory)
          }
        },
        delete: () => false,
        has: () => false,
        size: () => mockMemories.length,
        getIndexes: () => ({
          entities: {
            'user': ['mem_001', 'mem_002'],
            'peanuts': ['mem_001'],
            'dark mode': ['mem_002'],
          },
          topics: {
            'health': ['mem_001'],
            'food': ['mem_001'],
            'allergy': ['mem_001'],
            'preference': ['mem_002'],
            'ui': ['mem_002'],
          },
          timeline: [
            { time: '2026-03-07T10:00:00Z', id: 'mem_002' },
            { time: '2026-03-08T10:00:00Z', id: 'mem_001' },
          ],
          graph: {},
        }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => 'test response',
        generateJSON: async <T>(): Promise<T> => ({ scores: [0.9, 0.7] }) as T,
      },
      logger: {
        info: () => {},
        warn: () => {},
        error: () => {},
        debug: () => {},
      },
      config: {},
      getPlugin: () => undefined,
    }
  })

  describe('retrieve method', () => {
    it('should retrieve memories by entity', async () => {
      const results = await plugin.methods!.retrieve(mockContext, 'peanuts', {})

      expect(results.length).toBeGreaterThan(0)
      expect(results.some((m: Memory) => m.id === 'mem_001')).toBe(true)
    })

    it('should retrieve memories by topic', async () => {
      const results = await plugin.methods!.retrieve(mockContext, 'ui preference', {})

      expect(results.length).toBeGreaterThan(0)
      expect(results.some((m: Memory) => m.id === 'mem_002')).toBe(true)
    })

    it('should respect maxResults limit', async () => {
      const pluginWithLimit = retrieval({ maxResults: 1 })
      const results = await pluginWithLimit.methods!.retrieve(mockContext, 'user', {})

      expect(results.length).toBeLessThanOrEqual(1)
    })

    it('should return empty array for empty query', async () => {
      const results = await plugin.methods!.retrieve(mockContext, '', {})
      expect(results).toHaveLength(0)
    })

    it('should update access metadata on retrieved memories', async () => {
      const results = await plugin.methods!.retrieve(mockContext, 'peanuts', {})

      expect(results.length).toBeGreaterThan(0)

      // Check that access_count was incremented in the cache
      const updated = mockContext.cache.get('mem_001')
      expect(updated?.metadata.access_count).toBe(1)
      expect(updated?.metadata.last_accessed).toBeDefined()
    })
  })

  describe('onAfterRetrieve hook', () => {
    it('should cap results at maxResults', async () => {
      const pluginWithLimit = retrieval({ maxResults: 1 })

      const memories: Memory[] = [mockMemories[0], mockMemories[1]]

      const result = await pluginWithLimit.onAfterRetrieve!(memories, 'test query', mockContext)

      expect(result).toHaveLength(1)
    })

    it('should not fail on empty results', async () => {
      const memories: Memory[] = []

      await expect(
        plugin.onAfterRetrieve!(memories, 'test query', mockContext)
      ).resolves.toEqual([])
    })
  })
})
