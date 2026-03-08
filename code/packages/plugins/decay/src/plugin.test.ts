import { describe, it, expect, beforeEach } from 'vitest'
import { decay } from './plugin.js'
import type { PluginContext, Memory } from '@inkess/memory-core'

function makeMemory(overrides: Partial<Memory> & { id: string }): Memory {
  const defaults: Memory = {
    id: overrides.id,
    type: 'fact',
    layer: 'short-term',
    content: 'Test content',
    summary: 'Test summary',
    source: {
      session_id: 'sess_001',
      timestamp: '2026-03-01T00:00:00.000Z',
      context_snippet: 'Test',
    },
    metadata: {
      entities: [],
      topics: [],
      confidence: 0.9,
      access_count: 5,
      last_accessed: '2026-03-07T00:00:00.000Z',
      decay_score: 1.0,
    },
    links: [],
    created_at: '2026-03-01T00:00:00.000Z',
    updated_at: '2026-03-01T00:00:00.000Z',
    version: 1,
    status: 'active',
  }

  return {
    ...defaults,
    ...overrides,
    metadata: { ...defaults.metadata, ...overrides.metadata },
    source: { ...defaults.source, ...overrides.source },
  }
}

function createMockContext(memories: Memory[]): PluginContext {
  // Store memories by ID for in-place updates
  const store = new Map<string, Memory>()
  for (const m of memories) {
    store.set(m.id, m)
  }

  return {
    cache: {
      get: (id: string) => store.get(id) ?? null,
      getAll: () => Array.from(store.values()),
      getByEntity: () => [],
      getByTopic: () => [],
      getByType: () => [],
      getByLayer: (layer) => Array.from(store.values()).filter((m) => m.layer === layer),
      set: (memory: Memory) => {
        store.set(memory.id, memory)
      },
      delete: (id: string) => store.delete(id),
      has: (id: string) => store.has(id),
      size: () => store.size,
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
      generateJSON: async <T>(): Promise<T> => ({}) as T,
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
}

describe('DecayPlugin', () => {
  let plugin: ReturnType<typeof decay>

  beforeEach(() => {
    plugin = decay()
  })

  describe('decay method', () => {
    it('should recalculate decay scores — old unaccessed memory decays more than recent frequently-accessed', async () => {
      // Old memory: last accessed 60 days ago, low access count
      const oldMemory = makeMemory({
        id: 'mem_old',
        layer: 'long-term',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 1,
          last_accessed: '2026-01-07T00:00:00.000Z', // ~60 days ago from 2026-03-08
          decay_score: 1.0,
        },
      })

      // Recent memory: last accessed today, high access count
      const recentMemory = makeMemory({
        id: 'mem_recent',
        layer: 'long-term',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 50,
          last_accessed: '2026-03-08T00:00:00.000Z', // today
          decay_score: 1.0,
        },
      })

      const ctx = createMockContext([oldMemory, recentMemory])
      await plugin.methods!.decay(ctx)

      const updatedOld = ctx.cache.get('mem_old')!
      const updatedRecent = ctx.cache.get('mem_recent')!

      // Old memory should have decayed significantly more
      expect(updatedOld.metadata.decay_score).toBeLessThan(updatedRecent.metadata.decay_score)
      // Old memory should be much lower than its original 1.0
      expect(updatedOld.metadata.decay_score).toBeLessThan(0.5)
      // Recent memory should still be relatively high
      expect(updatedRecent.metadata.decay_score).toBeGreaterThan(0.5)
    })

    it('should archive memories below threshold', async () => {
      // Memory with very old last_accessed and low access — will drop below 0.1
      const decayedMemory = makeMemory({
        id: 'mem_decayed',
        layer: 'short-term',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.5,
          access_count: 1,
          last_accessed: '2025-01-01T00:00:00.000Z', // over a year ago
          decay_score: 0.8,
        },
      })

      // Another memory to provide max_access_count context
      const healthyMemory = makeMemory({
        id: 'mem_healthy',
        layer: 'short-term',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 10,
          last_accessed: '2026-03-08T00:00:00.000Z',
          decay_score: 1.0,
        },
      })

      const ctx = createMockContext([decayedMemory, healthyMemory])
      await plugin.methods!.decay(ctx)

      const archived = ctx.cache.get('mem_decayed')!
      expect(archived.layer).toBe('archive')
      expect(archived.status).toBe('archived')
      expect(archived.metadata.decay_score).toBeLessThan(0.1)
    })

    it('should NOT decay working memory', async () => {
      const workingMemory = makeMemory({
        id: 'mem_working',
        layer: 'working',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.5,
          access_count: 0,
          last_accessed: '2025-01-01T00:00:00.000Z',
          decay_score: 0.8,
        },
      })

      const ctx = createMockContext([workingMemory])
      await plugin.methods!.decay(ctx)

      const unchanged = ctx.cache.get('mem_working')!
      expect(unchanged.layer).toBe('working')
      expect(unchanged.status).toBe('active')
      expect(unchanged.metadata.decay_score).toBe(0.8)
    })

    it('should NOT decay already archived memories', async () => {
      const archivedMemory = makeMemory({
        id: 'mem_archived',
        layer: 'archive',
        status: 'archived',
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.5,
          access_count: 0,
          last_accessed: '2025-01-01T00:00:00.000Z',
          decay_score: 0.05,
        },
      })

      const ctx = createMockContext([archivedMemory])
      await plugin.methods!.decay(ctx)

      const unchanged = ctx.cache.get('mem_archived')!
      expect(unchanged.layer).toBe('archive')
      expect(unchanged.status).toBe('archived')
      expect(unchanged.metadata.decay_score).toBe(0.05)
    })
  })

  describe('scheduledTasks', () => {
    it('should register scheduled task with correct interval', () => {
      const defaultPlugin = decay()
      expect(defaultPlugin.scheduledTasks).toHaveLength(1)
      expect(defaultPlugin.scheduledTasks![0].name).toBe('memory-decay')
      // Default 12 hours = 43200 seconds
      expect(defaultPlugin.scheduledTasks![0].interval).toBe(43200)
    })

    it('should use custom interval from config', () => {
      const customPlugin = decay({ decayIntervalHours: 6 })
      expect(customPlugin.scheduledTasks![0].interval).toBe(21600) // 6 * 3600
    })
  })
})
