import { describe, it, expect, afterEach } from 'vitest'
import { DiskCache } from './disk-cache.js'
import { MemoryCache } from './memory-cache.js'
import type { Memory, SyncState } from '@inkess/memory-core'
import { rm, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

function makeMemory(id: string, overrides?: Partial<Memory>): Memory {
  return {
    id,
    type: 'fact',
    layer: 'long-term',
    content: `Content for ${id}`,
    summary: `Summary for ${id}`,
    source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
    metadata: { entities: ['alice'], topics: ['test'], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
    links: [],
    created_at: '2026-03-08T10:00:00Z',
    updated_at: '2026-03-08T10:00:00Z',
    version: 1,
    status: 'active',
    ...overrides,
  }
}

const defaultSyncState: SyncState = {
  syncToken: 'token_123',
  lastSyncAt: '2026-03-08T10:00:00Z',
  pendingCreated: [],
  pendingUpdated: [],
  pendingDeleted: [],
}

describe('DiskCache', () => {
  const dirs: string[] = []

  function testDir() {
    const dir = `.test-disk-cache-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    dirs.push(dir)
    return dir
  }

  afterEach(async () => {
    for (const dir of dirs) {
      await rm(dir, { recursive: true, force: true })
    }
    dirs.length = 0
  })

  it('should save and load memories roundtrip', async () => {
    const dir = testDir()
    const disk = new DiskCache(dir)
    const cache = new MemoryCache(100)

    cache.set(makeMemory('mem_001'))
    cache.set(makeMemory('mem_002'))

    await disk.save(cache, defaultSyncState)
    const loaded = await disk.load()

    expect(loaded).not.toBeNull()
    expect(loaded!.memories).toHaveLength(2)
    expect(loaded!.memories.map(m => m.id).sort()).toEqual(['mem_001', 'mem_002'])
    expect(loaded!.syncState.syncToken).toBe('token_123')
  })

  it('should preserve indexes through roundtrip', async () => {
    const dir = testDir()
    const disk = new DiskCache(dir)
    const cache = new MemoryCache(100)

    cache.set(makeMemory('mem_001', { metadata: { entities: ['alice', 'bob'], topics: ['work'], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 } }))
    await disk.save(cache, defaultSyncState)
    const loaded = await disk.load()

    expect(loaded!.indexes.entities['alice']).toContain('mem_001')
    expect(loaded!.indexes.entities['bob']).toContain('mem_001')
    expect(loaded!.indexes.topics['work']).toContain('mem_001')
  })

  it('should return null if no data exists', async () => {
    const dir = testDir()
    const disk = new DiskCache(dir)
    const loaded = await disk.load()
    expect(loaded).toBeNull()
  })

  it('should handle corrupt JSON gracefully', async () => {
    const dir = testDir()
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'memories.json'), 'not valid json', 'utf-8')
    const disk = new DiskCache(dir)
    const loaded = await disk.load()
    expect(loaded).toBeNull()
  })

  it('should handle missing indexes file gracefully', async () => {
    const dir = testDir()
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'memories.json'), '[]', 'utf-8')
    const disk = new DiskCache(dir)
    const loaded = await disk.load()
    expect(loaded).not.toBeNull()
    expect(loaded!.indexes.entities).toEqual({})
  })

  it('should clear all data', async () => {
    const dir = testDir()
    const disk = new DiskCache(dir)
    const cache = new MemoryCache(100)
    cache.set(makeMemory('mem_001'))
    await disk.save(cache, defaultSyncState)
    await disk.clear()
    const loaded = await disk.load()
    expect(loaded).toBeNull()
  })

  it('should preserve pendingSync state', async () => {
    const dir = testDir()
    const disk = new DiskCache(dir)
    const cache = new MemoryCache(100)
    const state: SyncState = {
      ...defaultSyncState,
      pendingCreated: ['mem_001'],
      pendingUpdated: ['mem_002'],
      pendingDeleted: ['mem_003'],
    }
    await disk.save(cache, state)
    const loaded = await disk.load()
    expect(loaded!.syncState.pendingCreated).toEqual(['mem_001'])
    expect(loaded!.syncState.pendingUpdated).toEqual(['mem_002'])
    expect(loaded!.syncState.pendingDeleted).toEqual(['mem_003'])
  })
})
