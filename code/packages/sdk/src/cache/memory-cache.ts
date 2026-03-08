import type {
  EntityIndex,
  GraphIndex,
  IndexData,
  Memory,
  MemoryCacheInterface,
  MemoryLayer,
  MemoryType,
  TimelineEntry,
  TopicIndex,
} from '@inkess/memory-core'

export class MemoryCache implements MemoryCacheInterface {
  private memories: Map<string, Memory> = new Map()
  private entityIndex: Map<string, Set<string>> = new Map()
  private topicIndex: Map<string, Set<string>> = new Map()
  private timeline: TimelineEntry[] = []
  private graph: Map<string, Set<string>> = new Map()
  private maxItems: number

  constructor(maxItems = 1000) {
    this.maxItems = maxItems
  }

  get(id: string): Memory | null {
    return this.memories.get(id) ?? null
  }

  getAll(): Memory[] {
    return Array.from(this.memories.values())
  }

  getByEntity(entity: string): Memory[] {
    const ids = this.entityIndex.get(entity)
    if (!ids) return []
    return this.resolveIds(ids)
  }

  getByTopic(topic: string): Memory[] {
    const ids = this.topicIndex.get(topic)
    if (!ids) return []
    return this.resolveIds(ids)
  }

  getByType(type: MemoryType): Memory[] {
    const result: Memory[] = []
    for (const memory of this.memories.values()) {
      if (memory.type === type) result.push(memory)
    }
    return result
  }

  getByLayer(layer: MemoryLayer): Memory[] {
    const result: Memory[] = []
    for (const memory of this.memories.values()) {
      if (memory.layer === layer) result.push(memory)
    }
    return result
  }

  set(memory: Memory): void {
    const existing = this.memories.get(memory.id)

    // Remove old index entries if updating
    if (existing) {
      this.removeFromIndexes(existing)
    }

    this.memories.set(memory.id, memory)
    this.addToIndexes(memory)

    // Enforce max items by evicting oldest archived memories
    if (this.memories.size > this.maxItems) {
      this.evict()
    }
  }

  delete(id: string): boolean {
    const memory = this.memories.get(id)
    if (!memory) return false

    this.removeFromIndexes(memory)
    this.memories.delete(id)

    // Remove from timeline
    this.timeline = this.timeline.filter((entry) => entry.id !== id)

    // Remove from graph
    this.graph.delete(id)
    for (const [, links] of this.graph) {
      links.delete(id)
    }

    return true
  }

  has(id: string): boolean {
    return this.memories.has(id)
  }

  size(): number {
    return this.memories.size
  }

  getIndexes(): IndexData {
    return {
      entities: this.serializeMapIndex(this.entityIndex),
      topics: this.serializeMapIndex(this.topicIndex),
      timeline: [...this.timeline],
      graph: this.serializeGraph(),
    }
  }

  updateIndexes(indexes: IndexData): void {
    // Merge entity index
    for (const [entity, ids] of Object.entries(indexes.entities)) {
      const existing = this.entityIndex.get(entity) ?? new Set()
      for (const id of ids) existing.add(id)
      this.entityIndex.set(entity, existing)
    }

    // Merge topic index
    for (const [topic, ids] of Object.entries(indexes.topics)) {
      const existing = this.topicIndex.get(topic) ?? new Set()
      for (const id of ids) existing.add(id)
      this.topicIndex.set(topic, existing)
    }

    // Merge timeline (deduplicate and sort)
    const timelineMap = new Map<string, TimelineEntry>()
    for (const entry of this.timeline) {
      timelineMap.set(entry.id, entry)
    }
    for (const entry of indexes.timeline) {
      timelineMap.set(entry.id, entry)
    }
    this.timeline = Array.from(timelineMap.values()).sort(
      (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
    )

    // Merge graph
    for (const [id, links] of Object.entries(indexes.graph)) {
      const existing = this.graph.get(id) ?? new Set()
      for (const link of links) existing.add(link)
      this.graph.set(id, existing)
    }
  }

  /**
   * Bulk load memories and indexes from sync data.
   * Clears existing data before loading.
   */
  loadFromData(memories: Memory[], indexes?: IndexData): void {
    this.memories.clear()
    this.entityIndex.clear()
    this.topicIndex.clear()
    this.timeline = []
    this.graph.clear()

    for (const memory of memories) {
      this.memories.set(memory.id, memory)
      this.addToIndexes(memory)
    }

    if (indexes) {
      this.updateIndexes(indexes)
    }
  }

  // --- Private helpers ---

  private resolveIds(ids: Set<string>): Memory[] {
    const result: Memory[] = []
    for (const id of ids) {
      const memory = this.memories.get(id)
      if (memory) result.push(memory)
    }
    return result
  }

  private addToIndexes(memory: Memory): void {
    // Entity index
    for (const entity of memory.metadata.entities) {
      const set = this.entityIndex.get(entity) ?? new Set()
      set.add(memory.id)
      this.entityIndex.set(entity, set)
    }

    // Topic index
    for (const topic of memory.metadata.topics) {
      const set = this.topicIndex.get(topic) ?? new Set()
      set.add(memory.id)
      this.topicIndex.set(topic, set)
    }

    // Timeline
    const existingIdx = this.timeline.findIndex((e) => e.id === memory.id)
    const entry: TimelineEntry = {
      time: memory.created_at,
      id: memory.id,
    }
    if (existingIdx >= 0) {
      this.timeline[existingIdx] = entry
    } else {
      this.timeline.push(entry)
      this.timeline.sort(
        (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
      )
    }

    // Graph
    if (memory.links.length > 0) {
      const linkSet = this.graph.get(memory.id) ?? new Set()
      for (const link of memory.links) linkSet.add(link)
      this.graph.set(memory.id, linkSet)
    }
  }

  private removeFromIndexes(memory: Memory): void {
    for (const entity of memory.metadata.entities) {
      const set = this.entityIndex.get(entity)
      if (set) {
        set.delete(memory.id)
        if (set.size === 0) this.entityIndex.delete(entity)
      }
    }

    for (const topic of memory.metadata.topics) {
      const set = this.topicIndex.get(topic)
      if (set) {
        set.delete(memory.id)
        if (set.size === 0) this.topicIndex.delete(topic)
      }
    }
  }

  private serializeMapIndex(
    index: Map<string, Set<string>>
  ): Record<string, string[]> {
    const result: Record<string, string[]> = {}
    for (const [key, set] of index) {
      result[key] = Array.from(set)
    }
    return result
  }

  private serializeGraph(): GraphIndex {
    const result: GraphIndex = {}
    for (const [id, links] of this.graph) {
      result[id] = Array.from(links)
    }
    return result
  }

  private evict(): void {
    // Evict archived memories first, then by oldest access time
    const sorted = Array.from(this.memories.values()).sort((a, b) => {
      // Archived first
      if (a.layer === 'archive' && b.layer !== 'archive') return -1
      if (a.layer !== 'archive' && b.layer === 'archive') return 1
      // Then by decay score (lower decay = evict first, stale memories go first)
      return a.metadata.decay_score - b.metadata.decay_score
    })

    while (this.memories.size > this.maxItems && sorted.length > 0) {
      const victim = sorted.shift()!
      this.delete(victim.id)
    }
  }
}
