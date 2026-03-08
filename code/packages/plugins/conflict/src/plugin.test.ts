import { describe, it, expect, beforeEach } from 'vitest'
import { conflict } from './plugin.js'
import type { PluginContext, Memory } from '@inkess/memory-core'

describe('ConflictPlugin', () => {
  let plugin: ReturnType<typeof conflict>
  let mockContext: PluginContext
  let existingMemories: Memory[]

  beforeEach(() => {
    plugin = conflict()

    existingMemories = [
      {
        id: 'mem_existing_001',
        type: 'fact',
        layer: 'long-term',
        content: 'User lives in Beijing',
        summary: 'User address',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-01T10:00:00Z',
          context_snippet: 'User said: I live in Beijing',
        },
        metadata: {
          entities: ['user', 'Beijing'],
          topics: ['location', 'address'],
          confidence: 0.95,
          access_count: 5,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 0.9,
        },
        links: [],
        created_at: '2026-03-01T10:00:00Z',
        updated_at: '2026-03-01T10:00:00Z',
        version: 1,
        status: 'active',
      },
    ]

    mockContext = {
      cache: {
        get: (id: string) => existingMemories.find(m => m.id === id) ?? null,
        getAll: () => existingMemories,
        getByEntity: (entity: string) =>
          existingMemories.filter(m => m.metadata.entities.includes(entity)),
        getByTopic: (topic: string) =>
          existingMemories.filter(m => m.metadata.topics.includes(topic)),
        getByType: () => [],
        getByLayer: () => [],
        set: (memory: Memory) => {
          const idx = existingMemories.findIndex(m => m.id === memory.id)
          if (idx >= 0) {
            existingMemories[idx] = memory
          } else {
            existingMemories.push(memory)
          }
        },
        delete: () => false,
        has: () => false,
        size: () => existingMemories.length,
        getIndexes: () => ({
          entities: {
            'user': ['mem_existing_001'],
            'Beijing': ['mem_existing_001'],
          },
          topics: {
            'location': ['mem_existing_001'],
            'address': ['mem_existing_001'],
          },
          timeline: [],
          graph: {},
        }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => 'test response',
        generateJSON: async <T>(prompt: string): Promise<T> => {
          // Mock LLM conflict detection
          if (prompt.includes('Shanghai')) {
            return [
              {
                existing_id: 'mem_existing_001',
                relation: 'update',
                reasoning: 'User moved to a new city',
                confidence: 0.95,
              },
            ] as T
          }
          return [] as T
        },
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

  describe('onAfterExtract hook', () => {
    it('should detect update conflict when user moves', async () => {
      const newMemories: Memory[] = [
        {
          id: 'mem_new_001',
          type: 'fact',
          layer: 'short-term',
          content: 'User lives in Shanghai',
          summary: 'User new address',
          source: {
            session_id: 'sess_002',
            timestamp: '2026-03-08T10:00:00Z',
            context_snippet: 'User said: I moved to Shanghai',
          },
          metadata: {
            entities: ['user', 'Shanghai'],
            topics: ['location', 'address'],
            confidence: 0.95,
            access_count: 0,
            last_accessed: '2026-03-08T10:00:00Z',
            decay_score: 1.0,
          },
          links: [],
          created_at: '2026-03-08T10:00:00Z',
          updated_at: '2026-03-08T10:00:00Z',
          version: 1,
          status: 'active',
        },
      ]

      const result = await plugin.onAfterExtract!(newMemories, mockContext)

      // Should mark old memory as deprecated
      const oldMemory = mockContext.cache.get('mem_existing_001')
      expect(oldMemory?.status).toBe('deprecated')

      // New memory should still be active
      expect(result[0].status).toBe('active')
    })

    it('should not detect conflict for unrelated memories', async () => {
      const newMemories: Memory[] = [
        {
          id: 'mem_new_002',
          type: 'fact',
          layer: 'short-term',
          content: 'User prefers dark mode',
          summary: 'UI preference',
          source: {
            session_id: 'sess_002',
            timestamp: '2026-03-08T10:00:00Z',
            context_snippet: 'User said: I prefer dark mode',
          },
          metadata: {
            entities: ['user', 'dark mode'],
            topics: ['preference', 'ui'],
            confidence: 0.9,
            access_count: 0,
            last_accessed: '2026-03-08T10:00:00Z',
            decay_score: 1.0,
          },
          links: [],
          created_at: '2026-03-08T10:00:00Z',
          updated_at: '2026-03-08T10:00:00Z',
          version: 1,
          status: 'active',
        },
      ]

      const result = await plugin.onAfterExtract!(newMemories, mockContext)

      // Should not affect existing memory
      const oldMemory = mockContext.cache.get('mem_existing_001')
      expect(oldMemory?.status).toBe('active')

      // New memory should remain unchanged
      expect(result[0].status).toBe('active')
    })

    it('should handle empty new memories', async () => {
      const result = await plugin.onAfterExtract!([], mockContext)
      expect(result).toEqual([])
    })

    it('should handle LLM errors gracefully', async () => {
      mockContext.llm.generateJSON = async () => {
        throw new Error('LLM error')
      }

      const newMemories: Memory[] = [
        {
          id: 'mem_new_003',
          type: 'fact',
          layer: 'short-term',
          content: 'Test memory',
          summary: 'Test',
          source: {
            session_id: 'sess_002',
            timestamp: '2026-03-08T10:00:00Z',
            context_snippet: 'Test',
          },
          metadata: {
            entities: [],
            topics: [],
            confidence: 0.9,
            access_count: 0,
            last_accessed: '2026-03-08T10:00:00Z',
            decay_score: 1.0,
          },
          links: [],
          created_at: '2026-03-08T10:00:00Z',
          updated_at: '2026-03-08T10:00:00Z',
          version: 1,
          status: 'active',
        },
      ]

      // Should not throw, just return original memories
      const result = await plugin.onAfterExtract!(newMemories, mockContext)
      expect(result).toEqual(newMemories)
    })
  })
})
