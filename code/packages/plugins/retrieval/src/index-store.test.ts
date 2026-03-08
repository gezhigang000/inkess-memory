import { describe, it, expect, beforeEach } from 'vitest'
import { IndexStore } from './index-store.js'
import type { MemoryCacheInterface, IndexData } from '@inkess/memory-core'

function makeCache(indexes: IndexData): MemoryCacheInterface {
  return {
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
    getIndexes: () => indexes,
    updateIndexes: () => {},
  }
}

const testIndexes: IndexData = {
  entities: {
    alice: ['mem_1'],
    google: ['mem_1', 'mem_2'],
    bob: ['mem_3'],
    'dark mode': ['mem_4'],
  },
  topics: {
    programming: ['mem_1', 'mem_2'],
    cooking: ['mem_3'],
    ui: ['mem_4'],
  },
  timeline: [
    { time: '2026-01-01T00:00:00Z', id: 'mem_1' },
    { time: '2026-02-01T00:00:00Z', id: 'mem_2' },
    { time: '2026-03-01T00:00:00Z', id: 'mem_3' },
    { time: '2026-03-08T00:00:00Z', id: 'mem_4' },
  ],
  graph: {
    mem_1: ['mem_2'],
    mem_2: ['mem_1', 'mem_3'],
  },
}

describe('IndexStore', () => {
  let store: IndexStore
  let cache: MemoryCacheInterface

  beforeEach(() => {
    store = new IndexStore()
    cache = makeCache(testIndexes)
  })

  describe('findByEntities', () => {
    it('should find exact entity matches', () => {
      const ids = store.findByEntities(['alice'], cache)
      expect(ids).toContain('mem_1')
    })

    it('should find partial entity matches', () => {
      const ids = store.findByEntities(['dark'], cache)
      expect(ids).toContain('mem_4')
    })

    it('should return empty for no matches', () => {
      const ids = store.findByEntities(['unknown_entity'], cache)
      expect(ids).toHaveLength(0)
    })

    it('should merge results from multiple entities', () => {
      const ids = store.findByEntities(['alice', 'bob'], cache)
      expect(ids).toContain('mem_1')
      expect(ids).toContain('mem_3')
    })

    it('should deduplicate results', () => {
      const ids = store.findByEntities(['google'], cache)
      const unique = new Set(ids)
      expect(ids.length).toBe(unique.size)
    })
  })

  describe('findByTopics', () => {
    it('should find exact topic matches', () => {
      const ids = store.findByTopics(['programming'], cache)
      expect(ids).toContain('mem_1')
      expect(ids).toContain('mem_2')
    })

    it('should find partial topic matches', () => {
      const ids = store.findByTopics(['program'], cache)
      expect(ids).toContain('mem_1')
    })

    it('should return empty for no matches', () => {
      const ids = store.findByTopics(['unknown_topic'], cache)
      expect(ids).toHaveLength(0)
    })
  })

  describe('findByTimeRange', () => {
    it('should return entries within range', () => {
      const ids = store.findByTimeRange('2026-01-15T00:00:00Z', '2026-03-05T00:00:00Z', cache)
      expect(ids).toContain('mem_2')
      expect(ids).toContain('mem_3')
      expect(ids).not.toContain('mem_1')
      expect(ids).not.toContain('mem_4')
    })

    it('should include boundaries', () => {
      const ids = store.findByTimeRange('2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', cache)
      expect(ids).toContain('mem_1')
    })

    it('should return empty for out-of-range', () => {
      const ids = store.findByTimeRange('2025-01-01T00:00:00Z', '2025-12-01T00:00:00Z', cache)
      expect(ids).toHaveLength(0)
    })
  })

  describe('findLinked', () => {
    it('should return linked IDs', () => {
      const ids = store.findLinked(['mem_1'], cache)
      expect(ids).toContain('mem_2')
    })

    it('should exclude input IDs from results', () => {
      const ids = store.findLinked(['mem_2'], cache)
      expect(ids).toContain('mem_1')
      expect(ids).toContain('mem_3')
      expect(ids).not.toContain('mem_2')
    })

    it('should return empty when no links exist', () => {
      const ids = store.findLinked(['mem_3'], cache)
      expect(ids).toHaveLength(0)
    })
  })

  describe('mergeAndDedup', () => {
    it('should merge multiple arrays', () => {
      const result = store.mergeAndDedup(['a', 'b'], ['c', 'd'])
      expect(result).toHaveLength(4)
    })

    it('should remove duplicates', () => {
      const result = store.mergeAndDedup(['a', 'b'], ['b', 'c'])
      expect(result).toHaveLength(3)
    })

    it('should handle empty arrays', () => {
      const result = store.mergeAndDedup([], [], [])
      expect(result).toHaveLength(0)
    })
  })
})
