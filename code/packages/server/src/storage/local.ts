import { mkdir, readFile, writeFile, readdir, unlink, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import type { Memory, IndexData } from '@inkess/memory-core'
import type { StorageProvider, SyncLogEntry, MemoryStats } from './interface.js'

export class LocalStorageProvider implements StorageProvider {
  private readonly basePath: string

  constructor(basePath: string = './data') {
    this.basePath = basePath
  }

  // ---- helpers ----

  private keyDir(keyHash: string): string {
    return join(this.basePath, keyHash)
  }

  private memoryDir(keyHash: string, layer: string, type: string): string {
    return join(this.keyDir(keyHash), 'memories', layer, type)
  }

  private memoryPath(keyHash: string, memory: Memory): string {
    return join(this.memoryDir(keyHash, memory.layer, memory.type), `${memory.id}.json`)
  }

  private indexesPath(keyHash: string): string {
    return join(this.keyDir(keyHash), 'indexes', 'indexes.json')
  }

  private syncLogPath(keyHash: string): string {
    return join(this.keyDir(keyHash), 'meta', 'sync-log.json')
  }

  private async ensureDir(dir: string): Promise<void> {
    await mkdir(dir, { recursive: true })
  }

  private async readJson<T>(filePath: string, fallback: T): Promise<T> {
    try {
      const raw = await readFile(filePath, 'utf-8')
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  }

  private async writeJson(filePath: string, data: unknown): Promise<void> {
    const dir = dirname(filePath)
    await this.ensureDir(dir)
    await writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
  }

  // ---- Memory operations ----

  async getMemory(keyHash: string, memoryId: string): Promise<Memory | null> {
    // We must search across layers and types since we only have the ID
    const memoriesRoot = join(this.keyDir(keyHash), 'memories')
    try {
      const layers = await readdir(memoriesRoot)
      for (const layer of layers) {
        const layerDir = join(memoriesRoot, layer)
        let types: string[]
        try {
          types = await readdir(layerDir)
        } catch {
          continue
        }
        for (const type of types) {
          const filePath = join(layerDir, type, `${memoryId}.json`)
          try {
            const raw = await readFile(filePath, 'utf-8')
            return JSON.parse(raw) as Memory
          } catch {
            continue
          }
        }
      }
    } catch {
      // memories dir doesn't exist yet
    }
    return null
  }

  async listMemories(keyHash: string, since?: string): Promise<Memory[]> {
    const memories: Memory[] = []
    const memoriesRoot = join(this.keyDir(keyHash), 'memories')

    let layers: string[]
    try {
      layers = await readdir(memoriesRoot)
    } catch {
      return memories
    }

    for (const layer of layers) {
      const layerDir = join(memoriesRoot, layer)
      let types: string[]
      try {
        types = await readdir(layerDir)
      } catch {
        continue
      }
      for (const type of types) {
        const typeDir = join(layerDir, type)
        let files: string[]
        try {
          files = await readdir(typeDir)
        } catch {
          continue
        }
        for (const file of files) {
          if (!file.endsWith('.json')) continue
          try {
            const raw = await readFile(join(typeDir, file), 'utf-8')
            const memory = JSON.parse(raw) as Memory
            if (since && memory.updated_at <= since) continue
            memories.push(memory)
          } catch {
            // skip corrupt files
          }
        }
      }
    }

    return memories
  }

  async putMemory(keyHash: string, memory: Memory): Promise<void> {
    // If the memory changed layer/type, remove old file first
    const existing = await this.getMemory(keyHash, memory.id)
    if (existing && (existing.layer !== memory.layer || existing.type !== memory.type)) {
      const oldPath = this.memoryPath(keyHash, existing)
      try {
        await unlink(oldPath)
      } catch {
        // old file may not exist
      }
    }

    const filePath = this.memoryPath(keyHash, memory)
    await this.writeJson(filePath, memory)
  }

  async deleteMemory(keyHash: string, memoryId: string): Promise<void> {
    const memory = await this.getMemory(keyHash, memoryId)
    if (!memory) return
    const filePath = this.memoryPath(keyHash, memory)
    try {
      await unlink(filePath)
    } catch {
      // already gone
    }
  }

  // ---- Index operations ----

  async getIndexes(keyHash: string): Promise<IndexData> {
    return this.readJson<IndexData>(this.indexesPath(keyHash), {
      entities: {},
      topics: {},
      timeline: [],
      graph: {},
    })
  }

  async putIndexes(keyHash: string, indexes: IndexData): Promise<void> {
    await this.writeJson(this.indexesPath(keyHash), indexes)
  }

  // ---- Sync log ----

  async getSyncLog(keyHash: string): Promise<SyncLogEntry[]> {
    return this.readJson<SyncLogEntry[]>(this.syncLogPath(keyHash), [])
  }

  async appendSyncLog(keyHash: string, entry: SyncLogEntry): Promise<void> {
    const log = await this.getSyncLog(keyHash)
    log.push(entry)
    await this.writeJson(this.syncLogPath(keyHash), log)
  }

  // ---- Stats ----

  async getStats(keyHash: string): Promise<MemoryStats> {
    const memories = await this.listMemories(keyHash)
    const byType: Record<string, number> = {}
    const byLayer: Record<string, number> = {}
    let totalSize = 0

    for (const memory of memories) {
      byType[memory.type] = (byType[memory.type] ?? 0) + 1
      byLayer[memory.layer] = (byLayer[memory.layer] ?? 0) + 1
      totalSize += Buffer.byteLength(JSON.stringify(memory), 'utf-8')
    }

    const log = await this.getSyncLog(keyHash)
    const lastEntry = log.length > 0 ? log[log.length - 1] : null

    return {
      total_memories: memories.length,
      by_type: byType,
      by_layer: byLayer,
      total_size_bytes: totalSize,
      last_sync: lastEntry?.timestamp ?? null,
    }
  }
}
