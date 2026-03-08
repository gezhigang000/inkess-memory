import type { Memory, SyncChanges } from '@inkess/memory-core'

export class SyncQueue {
  private created: Map<string, Memory> = new Map()
  private updated: Map<string, Memory> = new Map()
  private deleted: Set<string> = new Set()

  push(changes: SyncChanges): void {
    for (const memory of changes.created) {
      // If already in updated, it was created then updated locally — keep as created
      this.created.set(memory.id, memory)
      this.updated.delete(memory.id)
      this.deleted.delete(memory.id)
    }

    for (const memory of changes.updated) {
      // If was created locally, update the created entry instead
      if (this.created.has(memory.id)) {
        this.created.set(memory.id, memory)
      } else {
        this.updated.set(memory.id, memory)
      }
      this.deleted.delete(memory.id)
    }

    for (const id of changes.deleted) {
      // If was created locally, just remove from created (never synced)
      if (this.created.has(id)) {
        this.created.delete(id)
      } else {
        this.deleted.add(id)
        this.updated.delete(id)
      }
    }
  }

  pushCreated(memory: Memory): void {
    this.push({ created: [memory], updated: [], deleted: [] })
  }

  pushUpdated(memory: Memory): void {
    this.push({ created: [], updated: [memory], deleted: [] })
  }

  pushDeleted(id: string): void {
    this.push({ created: [], updated: [], deleted: [id] })
  }

  hasPending(): boolean {
    return (
      this.created.size > 0 ||
      this.updated.size > 0 ||
      this.deleted.size > 0
    )
  }

  getPending(): SyncChanges {
    return {
      created: Array.from(this.created.values()),
      updated: Array.from(this.updated.values()),
      deleted: Array.from(this.deleted),
    }
  }

  /**
   * Returns the current pending IDs for persistence.
   */
  getPendingIds(): {
    created: string[]
    updated: string[]
    deleted: string[]
  } {
    return {
      created: Array.from(this.created.keys()),
      updated: Array.from(this.updated.keys()),
      deleted: Array.from(this.deleted),
    }
  }

  flush(): void {
    this.created.clear()
    this.updated.clear()
    this.deleted.clear()
  }

  /**
   * Restore pending state from disk cache.
   */
  restore(
    created: Memory[],
    updated: Memory[],
    deletedIds: string[]
  ): void {
    for (const m of created) this.created.set(m.id, m)
    for (const m of updated) this.updated.set(m.id, m)
    for (const id of deletedIds) this.deleted.add(id)
  }
}
