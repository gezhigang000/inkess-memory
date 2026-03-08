import { describe, it, expect, beforeEach } from 'vitest'
import { MemoryCache } from './memory-cache.js'
import type { Memory } from '@inkess/memory-core'

describe('MemoryCache', () => {
  let cache: MemoryCache

  beforeEach(() => {
    cache = new MemoryCache(100)
  })

  describe('Basic Operations', () => {
    it('should store and retrieve a memory', () => {
      const memory: Memory = {
        id: 'mem_test_001',
        type: 'fact',
        layer: 'long-term',
        content: 'User prefers dark mode',
        summary: 'UI preference',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'User said: I prefer dark mode',
        },
        metadata: {
          entities: ['user', 'dark mode'],
          topics: ['preference', 'ui'],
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
      }

      cache.set(memory)
      const retrieved = cache.get('mem_test_001')

      expect(retrieved).toEqual(memory)
    })

    it('should return null for non-existent memory', () => {
      const result = cache.get('mem_nonexistent')
      expect(result).toBeNull()
    })

    it('should delete a memory', () => {
      const memory: Memory = {
        id: 'mem_test_002',
        type: 'fact',
        layer: 'long-term',
        content: 'Test content',
        summary: 'Test',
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
      }

      cache.set(memory)
      expect(cache.get('mem_test_002')).not.toBeNull()

      cache.delete('mem_test_002')
      expect(cache.get('mem_test_002')).toBeNull()
    })

    it('should list all memories', () => {
      const memory1: Memory = {
        id: 'mem_test_003',
        type: 'fact',
        layer: 'long-term',
        content: 'Memory 1',
        summary: 'Test 1',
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
      }

      const memory2: Memory = {
        ...memory1,
        id: 'mem_test_004',
        content: 'Memory 2',
        summary: 'Test 2',
      }

      cache.set(memory1)
      cache.set(memory2)

      const all = cache.getAll()
      expect(all).toHaveLength(2)
      expect(all.map(m => m.id)).toContain('mem_test_003')
      expect(all.map(m => m.id)).toContain('mem_test_004')
    })
  })

  describe('Index Operations', () => {
    it('should build entity index', () => {
      const memory: Memory = {
        id: 'mem_test_005',
        type: 'fact',
        layer: 'long-term',
        content: 'Alice works at Google',
        summary: 'Employment info',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: ['Alice', 'Google'],
          topics: ['employment'],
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
      }

      cache.set(memory)
      const indexes = cache.getIndexes()

      expect(indexes.entities['Alice']).toContain('mem_test_005')
      expect(indexes.entities['Google']).toContain('mem_test_005')
    })

    it('should build topic index', () => {
      const memory: Memory = {
        id: 'mem_test_006',
        type: 'fact',
        layer: 'long-term',
        content: 'User prefers TypeScript',
        summary: 'Language preference',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: ['programming', 'typescript'],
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
      }

      cache.set(memory)
      const indexes = cache.getIndexes()

      expect(indexes.topics['programming']).toContain('mem_test_006')
      expect(indexes.topics['typescript']).toContain('mem_test_006')
    })

    it('should build timeline index', () => {
      const memory: Memory = {
        id: 'mem_test_007',
        type: 'episode',
        layer: 'long-term',
        content: 'Important meeting',
        summary: 'Meeting',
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
      }

      cache.set(memory)
      const indexes = cache.getIndexes()

      expect(indexes.timeline).toHaveLength(1)
      expect(indexes.timeline[0].id).toBe('mem_test_007')
      expect(indexes.timeline[0].time).toBe('2026-03-08T10:00:00Z')
    })
  })

  describe('Eviction', () => {
    it('should evict low decay_score memories when cache is full', () => {
      const smallCache = new MemoryCache(3)

      const memory1: Memory = {
        id: 'mem_evict_001',
        type: 'fact',
        layer: 'long-term',
        content: 'High importance',
        summary: 'Important',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.95,
          access_count: 10,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 0.9, // High
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      const memory2: Memory = {
        ...memory1,
        id: 'mem_evict_002',
        content: 'Low importance',
        summary: 'Unimportant',
        metadata: {
          ...memory1.metadata,
          decay_score: 0.1, // Low - should be evicted first
        },
      }

      const memory3: Memory = {
        ...memory1,
        id: 'mem_evict_003',
        content: 'Medium importance',
        summary: 'Medium',
        metadata: {
          ...memory1.metadata,
          decay_score: 0.5,
        },
      }

      const memory4: Memory = {
        ...memory1,
        id: 'mem_evict_004',
        content: 'New high importance',
        summary: 'New',
        metadata: {
          ...memory1.metadata,
          decay_score: 0.8,
        },
      }

      smallCache.set(memory1)
      smallCache.set(memory2)
      smallCache.set(memory3)

      // Cache is full (3 items), adding 4th should evict memory2 (lowest decay_score)
      smallCache.set(memory4)

      expect(smallCache.get('mem_evict_001')).not.toBeNull() // High decay, kept
      expect(smallCache.get('mem_evict_002')).toBeNull()     // Low decay, evicted
      expect(smallCache.get('mem_evict_003')).not.toBeNull() // Medium decay, kept
      expect(smallCache.get('mem_evict_004')).not.toBeNull() // New high decay, kept
    })
  })

  describe('Additional Operations', () => {
    const baseMemory: Memory = {
      id: 'mem_base',
      type: 'fact',
      layer: 'long-term',
      content: 'Base content',
      summary: 'Base',
      source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
      metadata: { entities: ['alice'], topics: ['work'], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
      links: [],
      created_at: '2026-03-08T10:00:00Z',
      updated_at: '2026-03-08T10:00:00Z',
      version: 1,
      status: 'active',
    }

    it('has() should return true for existing memory', () => {
      cache.set({ ...baseMemory, id: 'mem_has_001' })
      expect(cache.has('mem_has_001')).toBe(true)
      expect(cache.has('mem_has_999')).toBe(false)
    })

    it('size() should return count of memories', () => {
      expect(cache.size()).toBe(0)
      cache.set({ ...baseMemory, id: 'mem_size_001' })
      expect(cache.size()).toBe(1)
      cache.set({ ...baseMemory, id: 'mem_size_002' })
      expect(cache.size()).toBe(2)
    })

    it('getByType() should filter by memory type', () => {
      cache.set({ ...baseMemory, id: 'mem_type_001', type: 'fact' })
      cache.set({ ...baseMemory, id: 'mem_type_002', type: 'episode' })
      cache.set({ ...baseMemory, id: 'mem_type_003', type: 'fact' })

      const facts = cache.getByType('fact')
      expect(facts).toHaveLength(2)
      expect(facts.every(m => m.type === 'fact')).toBe(true)

      const episodes = cache.getByType('episode')
      expect(episodes).toHaveLength(1)
    })

    it('getByLayer() should filter by memory layer', () => {
      cache.set({ ...baseMemory, id: 'mem_layer_001', layer: 'working' })
      cache.set({ ...baseMemory, id: 'mem_layer_002', layer: 'long-term' })
      cache.set({ ...baseMemory, id: 'mem_layer_003', layer: 'working' })

      const working = cache.getByLayer('working')
      expect(working).toHaveLength(2)
      expect(working.every(m => m.layer === 'working')).toBe(true)
    })

    it('loadFromData() should clear and load', () => {
      cache.set({ ...baseMemory, id: 'mem_old_001' })
      expect(cache.size()).toBe(1)

      cache.loadFromData([
        { ...baseMemory, id: 'mem_new_001' },
        { ...baseMemory, id: 'mem_new_002' },
      ])

      expect(cache.size()).toBe(2)
      expect(cache.get('mem_old_001')).toBeNull()
      expect(cache.get('mem_new_001')).not.toBeNull()
    })

    it('updateIndexes() should merge external indexes', () => {
      cache.set({ ...baseMemory, id: 'mem_idx_001', metadata: { ...baseMemory.metadata, entities: ['alice'] } })

      cache.updateIndexes({
        entities: { bob: ['mem_external_001'] },
        topics: { cooking: ['mem_external_001'] },
        timeline: [{ time: '2026-04-01T00:00:00Z', id: 'mem_external_001' }],
        graph: { mem_external_001: ['mem_idx_001'] },
      })

      const indexes = cache.getIndexes()
      expect(indexes.entities['bob']).toContain('mem_external_001')
      expect(indexes.entities['alice']).toContain('mem_idx_001')
      expect(indexes.topics['cooking']).toContain('mem_external_001')
      expect(indexes.graph['mem_external_001']).toContain('mem_idx_001')
    })

    it('graph index should track links', () => {
      cache.set({ ...baseMemory, id: 'mem_graph_001', links: ['mem_graph_002'] })
      cache.set({ ...baseMemory, id: 'mem_graph_002', links: ['mem_graph_001'] })

      const indexes = cache.getIndexes()
      expect(indexes.graph['mem_graph_001']).toContain('mem_graph_002')
      expect(indexes.graph['mem_graph_002']).toContain('mem_graph_001')
    })

    it('delete should clean up indexes', () => {
      cache.set({ ...baseMemory, id: 'mem_del_idx', metadata: { ...baseMemory.metadata, entities: ['unique_entity'], topics: ['unique_topic'] } })

      const beforeIndexes = cache.getIndexes()
      expect(beforeIndexes.entities['unique_entity']).toContain('mem_del_idx')

      cache.delete('mem_del_idx')

      const afterIndexes = cache.getIndexes()
      expect(afterIndexes.entities['unique_entity']).toBeUndefined()
      expect(afterIndexes.topics['unique_topic']).toBeUndefined()
    })

    it('updating a memory should re-index', () => {
      cache.set({ ...baseMemory, id: 'mem_reindex', metadata: { ...baseMemory.metadata, entities: ['old_entity'] } })
      expect(cache.getIndexes().entities['old_entity']).toContain('mem_reindex')

      cache.set({ ...baseMemory, id: 'mem_reindex', metadata: { ...baseMemory.metadata, entities: ['new_entity'] } })
      expect(cache.getIndexes().entities['old_entity']).toBeUndefined()
      expect(cache.getIndexes().entities['new_entity']).toContain('mem_reindex')
    })
  })
})
