import { describe, it, expect, beforeEach } from 'vitest'
import { SyncQueue } from './sync-queue.js'
import type { Memory } from '@inkess/memory-core'

function makeMemory(id: string): Memory {
  return {
    id,
    type: 'fact',
    layer: 'working',
    content: `Content ${id}`,
    summary: `Summary ${id}`,
    source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
    metadata: { entities: [], topics: [], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
    links: [],
    created_at: '2026-03-08T10:00:00Z',
    updated_at: '2026-03-08T10:00:00Z',
    version: 1,
    status: 'active',
  }
}

describe('SyncQueue', () => {
  let queue: SyncQueue

  beforeEach(() => {
    queue = new SyncQueue()
  })

  it('should start empty', () => {
    expect(queue.hasPending()).toBe(false)
    const pending = queue.getPending()
    expect(pending.created).toHaveLength(0)
    expect(pending.updated).toHaveLength(0)
    expect(pending.deleted).toHaveLength(0)
  })

  it('should track created memories', () => {
    queue.pushCreated(makeMemory('mem_001'))
    expect(queue.hasPending()).toBe(true)
    expect(queue.getPending().created).toHaveLength(1)
    expect(queue.getPending().created[0].id).toBe('mem_001')
  })

  it('should track updated memories', () => {
    queue.pushUpdated(makeMemory('mem_001'))
    expect(queue.hasPending()).toBe(true)
    expect(queue.getPending().updated).toHaveLength(1)
  })

  it('should track deleted memories', () => {
    queue.pushDeleted('mem_001')
    expect(queue.hasPending()).toBe(true)
    expect(queue.getPending().deleted).toContain('mem_001')
  })

  describe('Smart dedup', () => {
    it('create then update same ID → stays in created with latest data', () => {
      const m1 = makeMemory('mem_001')
      const m2 = { ...m1, content: 'Updated content' }
      queue.pushCreated(m1)
      queue.pushUpdated(m2)
      const pending = queue.getPending()
      expect(pending.created).toHaveLength(1)
      expect(pending.created[0].content).toBe('Updated content')
      expect(pending.updated).toHaveLength(0)
    })

    it('create then delete same ID → removed from both', () => {
      queue.pushCreated(makeMemory('mem_001'))
      queue.pushDeleted('mem_001')
      const pending = queue.getPending()
      expect(pending.created).toHaveLength(0)
      expect(pending.deleted).toHaveLength(0)
      expect(queue.hasPending()).toBe(false)
    })

    it('update then delete → in deleted only', () => {
      queue.pushUpdated(makeMemory('mem_001'))
      queue.pushDeleted('mem_001')
      const pending = queue.getPending()
      expect(pending.updated).toHaveLength(0)
      expect(pending.deleted).toContain('mem_001')
    })

    it('delete then create same ID → in created (re-create)', () => {
      queue.pushDeleted('mem_001')
      queue.pushCreated(makeMemory('mem_001'))
      const pending = queue.getPending()
      expect(pending.created).toHaveLength(1)
      expect(pending.deleted).toHaveLength(0)
    })
  })

  it('should flush all pending items', () => {
    queue.pushCreated(makeMemory('mem_001'))
    queue.pushUpdated(makeMemory('mem_002'))
    queue.pushDeleted('mem_003')
    queue.flush()
    expect(queue.hasPending()).toBe(false)
  })

  it('should return correct pending IDs', () => {
    queue.pushCreated(makeMemory('mem_001'))
    queue.pushUpdated(makeMemory('mem_002'))
    queue.pushDeleted('mem_003')
    const ids = queue.getPendingIds()
    expect(ids.created).toEqual(['mem_001'])
    expect(ids.updated).toEqual(['mem_002'])
    expect(ids.deleted).toEqual(['mem_003'])
  })

  it('should restore from saved state', () => {
    queue.restore(
      [makeMemory('mem_001')],
      [makeMemory('mem_002')],
      ['mem_003'],
    )
    expect(queue.hasPending()).toBe(true)
    const pending = queue.getPending()
    expect(pending.created).toHaveLength(1)
    expect(pending.updated).toHaveLength(1)
    expect(pending.deleted).toHaveLength(1)
  })
})
