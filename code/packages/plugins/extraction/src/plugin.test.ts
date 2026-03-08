import { describe, it, expect, beforeEach } from 'vitest'
import { extraction } from './plugin.js'
import type { PluginContext, Message, Memory } from '@inkess/memory-core'

describe('ExtractionPlugin', () => {
  let plugin: ReturnType<typeof extraction>
  let mockContext: PluginContext

  beforeEach(() => {
    plugin = extraction()

    // Mock plugin context
    mockContext = {
      cache: {
        get: () => null,
        getAll: () => [],
        getByEntity: () => [],
        getByTopic: () => [],
        getByType: () => [],
        getByLayer: () => [],
        set: () => {},
        delete: () => false,
        has: () => false,
        size: () => 0,
        getIndexes: () => ({
          entities: {},
          topics: {},
          timeline: [],
          graph: {},
        }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => 'test response',
        generateJSON: async <T>(): Promise<T> => [
          {
            content: 'User prefers dark mode',
            summary: 'User prefers dark mode for apps',
            type: 'fact',
            entities: ['user', 'dark mode'],
            topics: ['preference', 'ui'],
            confidence: 0.95,
          },
        ] as T,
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

  describe('extract method', () => {
    it('should extract memories from messages', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'I prefer dark mode for all my apps' },
        { role: 'assistant', content: 'Got it, I will remember your preference for dark mode' },
      ]

      const memories = await plugin.methods!.extract(mockContext, messages)

      expect(memories).toHaveLength(1)
      expect(memories[0].content).toBe('User prefers dark mode')
      expect(memories[0].type).toBe('fact')
      expect(memories[0].metadata.entities).toContain('user')
      expect(memories[0].metadata.confidence).toBe(0.95)
    })

    it('should generate valid memory IDs', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test message' },
      ]

      const memories = await plugin.methods!.extract(mockContext, messages)

      expect(memories[0].id).toMatch(/^mem_[a-f0-9-]{36}$/)
    })

    it('should set correct timestamps', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test message' },
      ]

      const beforeTime = new Date().toISOString()
      const memories = await plugin.methods!.extract(mockContext, messages)
      const afterTime = new Date().toISOString()

      expect(memories[0].created_at >= beforeTime).toBe(true)
      expect(memories[0].created_at <= afterTime).toBe(true)
      expect(memories[0].updated_at).toBe(memories[0].created_at)
    })

    it('should return empty array for empty messages', async () => {
      const memories = await plugin.methods!.extract(mockContext, [])
      expect(memories).toHaveLength(0)
    })

    it('should handle LLM errors gracefully', async () => {
      mockContext.llm.generateJSON = async () => {
        throw new Error('LLM error')
      }

      const messages: Message[] = [
        { role: 'user', content: 'Test message' },
      ]

      const memories = await plugin.methods!.extract(mockContext, messages)
      expect(memories).toHaveLength(0)
    })
  })

  describe('onAfterExtract hook', () => {
    it('should filter out low confidence memories', async () => {
      const memories: Memory[] = [
        {
          id: 'mem_001',
          type: 'fact',
          layer: 'short-term',
          content: 'High confidence',
          summary: 'High',
          source: {
            session_id: 'sess_001',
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
        {
          id: 'mem_002',
          type: 'fact',
          layer: 'short-term',
          content: 'Low confidence',
          summary: 'Low',
          source: {
            session_id: 'sess_001',
            timestamp: '2026-03-08T10:00:00Z',
            context_snippet: 'Test',
          },
          metadata: {
            entities: [],
            topics: [],
            confidence: 0.5, // Below 0.6 threshold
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

      const filtered = await plugin.onAfterExtract!(memories, mockContext)

      expect(filtered).toHaveLength(1)
      expect(filtered[0].id).toBe('mem_001')
    })

    it('should cap memories at maxExtractionsPerCall limit', async () => {
      const pluginWithLimit = extraction({ maxExtractionsPerCall: 2 })

      const memories: Memory[] = Array.from({ length: 5 }, (_, i) => ({
        id: `mem_00${i}`,
        type: 'fact' as const,
        layer: 'short-term' as const,
        content: `Memory ${i}`,
        summary: `Test ${i}`,
        source: {
          session_id: 'sess_001',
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
        status: 'active' as const,
      }))

      const capped = await pluginWithLimit.onAfterExtract!(memories, mockContext)

      expect(capped).toHaveLength(2)
    })
  })
})
