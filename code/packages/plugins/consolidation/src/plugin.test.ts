import { describe, it, expect, beforeEach, vi } from 'vitest'
import { consolidation } from './plugin.js'
import type { PluginContext, Memory, MemoryLayer } from '@inkess/memory-core'

function makeMemory(overrides: Partial<Memory> & { id: string }): Memory {
  return {
    type: 'fact',
    layer: 'short-term',
    content: `Content for ${overrides.id}`,
    summary: `Summary for ${overrides.id}`,
    source: {
      session_id: 'sess_001',
      timestamp: '2026-03-01T00:00:00.000Z',
      context_snippet: 'test',
    },
    metadata: {
      entities: [],
      topics: [],
      confidence: 0.9,
      access_count: 0,
      last_accessed: '2026-03-01T00:00:00.000Z',
      decay_score: 1.0,
    },
    links: [],
    created_at: '2026-03-01T00:00:00.000Z',
    updated_at: '2026-03-01T00:00:00.000Z',
    version: 1,
    status: 'active',
    ...overrides,
  }
}

describe('ConsolidationPlugin', () => {
  let mockMemories: Map<string, Memory>
  let mockContext: PluginContext

  beforeEach(() => {
    mockMemories = new Map()

    mockContext = {
      cache: {
        get: (id: string) => mockMemories.get(id) ?? null,
        getAll: () => [...mockMemories.values()],
        getByEntity: () => [],
        getByTopic: () => [],
        getByType: () => [],
        getByLayer: (layer: MemoryLayer) =>
          [...mockMemories.values()].filter((m) => m.layer === layer),
        set: (memory: Memory) => {
          mockMemories.set(memory.id, memory)
        },
        delete: () => false,
        has: (id: string) => mockMemories.has(id),
        size: () => mockMemories.size,
        getIndexes: () => ({
          entities: {},
          topics: {},
          timeline: [],
          graph: {},
        }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => 'test',
        generateJSON: async <T>(_prompt: string): Promise<T> => {
          // Default: promote all eligible IDs
          const shortTerm = [...mockMemories.values()].filter(
            (m) => m.layer === 'short-term' && m.status === 'active',
          )
          return {
            promote: shortTerm.map((m) => m.id),
            merge: [],
            discard: [],
          } as T
        },
      },
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
      config: {},
      getPlugin: () => undefined,
    }
  })

  it('should promote short-term memories to long-term', async () => {
    // Create memories older than 24 hours
    const mem1 = makeMemory({ id: 'mem_001', created_at: '2026-03-01T00:00:00.000Z' })
    const mem2 = makeMemory({ id: 'mem_002', created_at: '2026-03-01T00:00:00.000Z' })
    mockMemories.set(mem1.id, mem1)
    mockMemories.set(mem2.id, mem2)

    const plugin = consolidation({ minAgeHours: 24 })
    await plugin.methods!.consolidate(mockContext)

    expect(mockMemories.get('mem_001')!.layer).toBe('long-term')
    expect(mockMemories.get('mem_002')!.layer).toBe('long-term')
  })

  it('should NOT consolidate memories younger than minAgeHours', async () => {
    // Memory created just now — should not be eligible
    const recentTime = new Date().toISOString()
    const mem = makeMemory({ id: 'mem_recent', created_at: recentTime })
    mockMemories.set(mem.id, mem)

    const plugin = consolidation({ minAgeHours: 24 })
    await plugin.methods!.consolidate(mockContext)

    // Should remain short-term since it was too young
    expect(mockMemories.get('mem_recent')!.layer).toBe('short-term')
  })

  it('should handle LLM errors gracefully', async () => {
    const mem = makeMemory({ id: 'mem_001', created_at: '2026-03-01T00:00:00.000Z' })
    mockMemories.set(mem.id, mem)

    mockContext.llm.generateJSON = async () => {
      throw new Error('LLM service unavailable')
    }

    const plugin = consolidation({ minAgeHours: 24 })

    // Should not throw
    await expect(plugin.methods!.consolidate(mockContext)).resolves.toBeUndefined()

    // Memory should remain unchanged
    expect(mockMemories.get('mem_001')!.layer).toBe('short-term')
    expect(mockMemories.get('mem_001')!.status).toBe('active')
    expect(mockContext.logger.warn).toHaveBeenCalled()
  })

  it('should handle empty short-term layer', async () => {
    // No memories at all
    const plugin = consolidation({ minAgeHours: 24 })

    await expect(plugin.methods!.consolidate(mockContext)).resolves.toBeUndefined()
    expect(mockContext.logger.debug).toHaveBeenCalledWith(
      'No short-term memories eligible for consolidation',
    )
  })

  it('should register scheduled task with correct interval', () => {
    const plugin = consolidation({ consolidationIntervalHours: 12 })

    expect(plugin.scheduledTasks).toHaveLength(1)
    expect(plugin.scheduledTasks![0].name).toBe('consolidation')
    expect(plugin.scheduledTasks![0].interval).toBe(12 * 60 * 60) // 12 hours in seconds
  })
})
