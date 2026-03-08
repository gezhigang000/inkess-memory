import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { IndexData, Memory } from '@inkess/memory-core'
import type { MemoryCache } from './memory-cache.js'

export interface SyncState {
  syncToken: string | null
  lastSyncAt: string | null
  pendingCreated: string[]
  pendingUpdated: string[]
  pendingDeleted: string[]
}

export interface DiskCacheData {
  memories: Memory[]
  indexes: IndexData
  syncState: SyncState
}

const MEMORIES_FILE = 'memories.json'
const INDEXES_FILE = 'indexes.json'
const SYNC_STATE_FILE = 'sync-state.json'

export class DiskCache {
  private dirPath: string

  constructor(dirPath: string) {
    this.dirPath = dirPath
  }

  async save(cache: MemoryCache, syncState: SyncState): Promise<void> {
    await this.ensureDir()

    const memoriesPath = join(this.dirPath, MEMORIES_FILE)
    const indexesPath = join(this.dirPath, INDEXES_FILE)
    const syncStatePath = join(this.dirPath, SYNC_STATE_FILE)

    const memories = cache.getAll()
    const indexes = cache.getIndexes()

    await Promise.all([
      writeFile(memoriesPath, JSON.stringify(memories, null, 2), 'utf-8'),
      writeFile(indexesPath, JSON.stringify(indexes, null, 2), 'utf-8'),
      writeFile(
        syncStatePath,
        JSON.stringify(syncState, null, 2),
        'utf-8'
      ),
    ])
  }

  async load(): Promise<DiskCacheData | null> {
    const memoriesPath = join(this.dirPath, MEMORIES_FILE)
    const indexesPath = join(this.dirPath, INDEXES_FILE)
    const syncStatePath = join(this.dirPath, SYNC_STATE_FILE)

    if (!existsSync(memoriesPath)) {
      return null
    }

    try {
      const [memoriesRaw, indexesRaw, syncStateRaw] = await Promise.all([
        readFile(memoriesPath, 'utf-8'),
        existsSync(indexesPath)
          ? readFile(indexesPath, 'utf-8')
          : Promise.resolve('null'),
        existsSync(syncStatePath)
          ? readFile(syncStatePath, 'utf-8')
          : Promise.resolve('null'),
      ])

      const memories: Memory[] = JSON.parse(memoriesRaw)
      const indexes: IndexData = JSON.parse(indexesRaw) ?? {
        entities: {},
        topics: {},
        timeline: [],
        graph: {},
      }
      const syncState: SyncState = JSON.parse(syncStateRaw) ?? {
        syncToken: null,
        lastSyncAt: null,
        pendingCreated: [],
        pendingUpdated: [],
        pendingDeleted: [],
      }

      return { memories, indexes, syncState }
    } catch {
      return null
    }
  }

  async clear(): Promise<void> {
    if (existsSync(this.dirPath)) {
      await rm(this.dirPath, { recursive: true, force: true })
    }
  }

  private async ensureDir(): Promise<void> {
    if (!existsSync(this.dirPath)) {
      await mkdir(this.dirPath, { recursive: true })
    }
  }
}
