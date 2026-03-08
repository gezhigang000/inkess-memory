import type { Memory, IndexData } from '@inkess/memory-core'
import type { StorageProvider, SyncLogEntry, MemoryStats } from './interface.js'

/**
 * Cloudflare R2 storage provider
 * Uses R2 bucket binding in Workers environment
 */

export interface R2Env {
  MEMORY_BUCKET: R2Bucket
}

interface R2Bucket {
  get(key: string): Promise<R2Object | null>
  put(key: string, value: string | ArrayBuffer | ReadableStream): Promise<void>
  delete(key: string): Promise<void>
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<R2Objects>
}

interface R2Object {
  key: string
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

interface R2Objects {
  objects: R2Object[]
  truncated: boolean
  cursor?: string
}

export class R2Storage implements StorageProvider {
  private bucket: R2Bucket

  constructor(env: R2Env) {
    this.bucket = env.MEMORY_BUCKET
  }

  private getMemoryPath(keyHash: string, memoryId: string): string {
    return `${keyHash}/memories/long-term/facts/${memoryId}.json`
  }

  private getIndexPath(keyHash: string): string {
    return `${keyHash}/indexes/indexes.json`
  }

  private getSyncLogPath(keyHash: string): string {
    return `${keyHash}/meta/sync-log.json`
  }

  async getMemory(keyHash: string, memoryId: string): Promise<Memory | null> {
    const path = this.getMemoryPath(keyHash, memoryId)
    const object = await this.bucket.get(path)
    if (!object) return null

    const text = await object.text()
    return JSON.parse(text) as Memory
  }

  async listMemories(keyHash: string, since?: string): Promise<Memory[]> {
    const prefix = `${keyHash}/memories/`
    const memories: Memory[] = []

    let cursor: string | undefined
    let truncated = true

    while (truncated) {
      const result = await this.bucket.list({ prefix, limit: 1000, cursor })

      for (const object of result.objects) {
        try {
          const text = await object.text()
          const memory = JSON.parse(text) as Memory

          if (since && memory.updated_at < since) continue

          memories.push(memory)
        } catch (err) {
          console.error(`Failed to parse memory from ${object.key}:`, err)
        }
      }

      truncated = result.truncated
      cursor = result.cursor
    }

    return memories
  }

  async putMemory(keyHash: string, memory: Memory): Promise<void> {
    const path = this.getMemoryPath(keyHash, memory.id)
    await this.bucket.put(path, JSON.stringify(memory, null, 2))
  }

  async deleteMemory(keyHash: string, memoryId: string): Promise<void> {
    const path = this.getMemoryPath(keyHash, memoryId)
    await this.bucket.delete(path)
  }

  async getIndexes(keyHash: string): Promise<IndexData> {
    const path = this.getIndexPath(keyHash)
    const object = await this.bucket.get(path)

    if (!object) {
      return {
        entity_index: {},
        topic_index: {},
        timeline: [],
        graph: {},
      }
    }

    const text = await object.text()
    return JSON.parse(text) as IndexData
  }

  async putIndexes(keyHash: string, indexes: IndexData): Promise<void> {
    const path = this.getIndexPath(keyHash)
    await this.bucket.put(path, JSON.stringify(indexes, null, 2))
  }

  async getSyncLog(keyHash: string): Promise<SyncLogEntry[]> {
    const path = this.getSyncLogPath(keyHash)
    const object = await this.bucket.get(path)

    if (!object) return []

    const text = await object.text()
    return JSON.parse(text) as SyncLogEntry[]
  }

  async appendSyncLog(keyHash: string, entry: SyncLogEntry): Promise<void> {
    const log = await this.getSyncLog(keyHash)
    log.push(entry)

    // Keep only last 1000 entries
    if (log.length > 1000) {
      log.splice(0, log.length - 1000)
    }

    const path = this.getSyncLogPath(keyHash)
    await this.bucket.put(path, JSON.stringify(log, null, 2))
  }

  async getStats(keyHash: string): Promise<MemoryStats> {
    const memories = await this.listMemories(keyHash)

    const stats: MemoryStats = {
      total_memories: memories.length,
      by_type: {},
      by_layer: {},
      total_size_bytes: 0,
      last_sync: null,
    }

    for (const memory of memories) {
      stats.by_type[memory.type] = (stats.by_type[memory.type] || 0) + 1
      stats.by_layer[memory.layer] = (stats.by_layer[memory.layer] || 0) + 1
      stats.total_size_bytes += JSON.stringify(memory).length

      if (!stats.last_sync || memory.updated_at > stats.last_sync) {
        stats.last_sync = memory.updated_at
      }
    }

    return stats
  }
}
