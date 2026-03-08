import { Hono } from 'hono'
import type { SyncPullRequest, SyncPushRequest, Memory, MemoryType, MemoryLayer } from '@inkess/memory-core'
import type { AuthEnv } from '../middleware/auth.js'
import type { StorageProvider, SyncLogEntry } from '../storage/interface.js'

const MEMORY_ID_PATTERN = /^mem_[a-z0-9\-_]+$/
const VALID_TYPES: MemoryType[] = ['fact', 'episode', 'pattern', 'relation']
const VALID_LAYERS: MemoryLayer[] = ['working', 'short-term', 'long-term', 'archive']
const MAX_BATCH_SIZE = 100

function isValidMemoryId(id: string): boolean {
  return typeof id === 'string' && MEMORY_ID_PATTERN.test(id) && id.length < 200
}

function isValidMemory(m: any): m is Memory {
  return (
    m &&
    typeof m === 'object' &&
    typeof m.id === 'string' &&
    isValidMemoryId(m.id) &&
    typeof m.content === 'string' &&
    typeof m.type === 'string' &&
    VALID_TYPES.includes(m.type) &&
    typeof m.layer === 'string' &&
    VALID_LAYERS.includes(m.layer) &&
    typeof m.version === 'number'
  )
}

export function createSyncRoutes(storage: StorageProvider): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()

  /**
   * POST /pull
   * Pull memories, indexes, and deleted IDs since a given sync token / timestamp.
   */
  app.post('/pull', async (c) => {
    const keyHash = c.get('keyHash')
    const body = await c.req.json<SyncPullRequest>()
    const since = body.since

    const [memories, indexes, syncLog] = await Promise.all([
      storage.listMemories(keyHash, since),
      storage.getIndexes(keyHash),
      storage.getSyncLog(keyHash),
    ])

    // Collect IDs of memories deleted since the given timestamp
    const deleted: string[] = []
    if (since) {
      for (const entry of syncLog) {
        if (entry.action === 'delete' && entry.timestamp > since) {
          deleted.push(entry.memory_id)
        }
      }
    }

    const syncToken = new Date().toISOString()

    return c.json({
      memories,
      deleted,
      indexes,
      sync_token: syncToken,
    })
  })

  /**
   * POST /push
   * Push created, updated, and deleted memories. Returns conflicts if any.
   */
  app.post('/push', async (c) => {
    const keyHash = c.get('keyHash')
    const body = await c.req.json<SyncPushRequest>()

    // Input validation
    if (!Array.isArray(body.created) || !Array.isArray(body.updated) || !Array.isArray(body.deleted)) {
      return c.json({ error: 'Invalid payload: created, updated, deleted must be arrays' }, 400)
    }

    const totalItems = body.created.length + body.updated.length + body.deleted.length
    if (totalItems > MAX_BATCH_SIZE) {
      return c.json({ error: `Batch too large: ${totalItems} items exceeds limit of ${MAX_BATCH_SIZE}` }, 413)
    }

    for (const m of body.created) {
      if (!isValidMemory(m)) {
        return c.json({ error: `Invalid memory in created` }, 400)
      }
    }
    for (const m of body.updated) {
      if (!isValidMemory(m)) {
        return c.json({ error: `Invalid memory in updated` }, 400)
      }
    }
    for (const id of body.deleted) {
      if (!isValidMemoryId(id)) {
        return c.json({ error: `Invalid memory ID in deleted: ${id}` }, 400)
      }
    }

    const now = new Date().toISOString()
    const conflicts: Array<{
      memory_id: string
      local_version: number
      remote_version: number
      remote_memory: Memory
    }> = []

    // Process created memories
    for (const memory of body.created) {
      await storage.putMemory(keyHash, memory)
      await storage.appendSyncLog(keyHash, {
        timestamp: now,
        action: 'create',
        memory_id: memory.id,
        version: memory.version,
      })
    }

    // Process updated memories (with version conflict detection)
    for (const memory of body.updated) {
      const existing = await storage.getMemory(keyHash, memory.id)

      if (existing && existing.version > memory.version) {
        // Remote has a newer version -- conflict
        conflicts.push({
          memory_id: memory.id,
          local_version: memory.version,
          remote_version: existing.version,
          remote_memory: existing,
        })
        continue
      }

      await storage.putMemory(keyHash, memory)
      await storage.appendSyncLog(keyHash, {
        timestamp: now,
        action: 'update',
        memory_id: memory.id,
        version: memory.version,
      })
    }

    // Process deletions
    for (const id of body.deleted) {
      await storage.deleteMemory(keyHash, id)
      await storage.appendSyncLog(keyHash, {
        timestamp: now,
        action: 'delete',
        memory_id: id,
      })
    }

    // Update indexes
    if (body.indexes) {
      await storage.putIndexes(keyHash, body.indexes)
    }

    const syncToken = new Date().toISOString()

    const response: { sync_token: string; conflicts?: typeof conflicts } = {
      sync_token: syncToken,
    }

    if (conflicts.length > 0) {
      response.conflicts = conflicts
    }

    return c.json(response)
  })

  return app
}
