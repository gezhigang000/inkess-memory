import type { Memory, IndexData } from '@inkess/memory-core'

export interface SyncLogEntry {
  timestamp: string
  action: 'create' | 'update' | 'delete'
  memory_id: string
  version?: number
}

export interface MemoryStats {
  total_memories: number
  by_type: Record<string, number>
  by_layer: Record<string, number>
  total_size_bytes: number
  last_sync: string | null
}

export interface StorageProvider {
  // Memory operations
  getMemory(keyHash: string, memoryId: string): Promise<Memory | null>
  listMemories(keyHash: string, since?: string): Promise<Memory[]>
  putMemory(keyHash: string, memory: Memory): Promise<void>
  deleteMemory(keyHash: string, memoryId: string): Promise<void>

  // Index operations
  getIndexes(keyHash: string): Promise<IndexData>
  putIndexes(keyHash: string, indexes: IndexData): Promise<void>

  // Sync log
  getSyncLog(keyHash: string): Promise<SyncLogEntry[]>
  appendSyncLog(keyHash: string, entry: SyncLogEntry): Promise<void>

  // Stats
  getStats(keyHash: string): Promise<MemoryStats>
}
