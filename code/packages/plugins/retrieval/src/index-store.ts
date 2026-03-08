import type { MemoryCacheInterface } from '@inkess/memory-core'

export class IndexStore {
  /**
   * Find memory IDs that match any of the given entities.
   */
  findByEntities(entities: string[], cache: MemoryCacheInterface): string[] {
    const indexes = cache.getIndexes()
    const ids = new Set<string>()

    for (const entity of entities) {
      const normalized = entity.toLowerCase().trim()
      // Exact match
      const exact = indexes.entities[normalized]
      if (exact) {
        for (const id of exact) ids.add(id)
      }
      // Partial match — check if any indexed entity contains or is contained by the query entity
      for (const [indexedEntity, memoryIds] of Object.entries(indexes.entities)) {
        if (
          indexedEntity !== normalized &&
          (indexedEntity.includes(normalized) || normalized.includes(indexedEntity))
        ) {
          for (const id of memoryIds) ids.add(id)
        }
      }
    }

    return Array.from(ids)
  }

  /**
   * Find memory IDs that match any of the given topics.
   */
  findByTopics(topics: string[], cache: MemoryCacheInterface): string[] {
    const indexes = cache.getIndexes()
    const ids = new Set<string>()

    for (const topic of topics) {
      const normalized = topic.toLowerCase().trim()
      const exact = indexes.topics[normalized]
      if (exact) {
        for (const id of exact) ids.add(id)
      }
      // Partial match
      for (const [indexedTopic, memoryIds] of Object.entries(indexes.topics)) {
        if (
          indexedTopic !== normalized &&
          (indexedTopic.includes(normalized) || normalized.includes(indexedTopic))
        ) {
          for (const id of memoryIds) ids.add(id)
        }
      }
    }

    return Array.from(ids)
  }

  /**
   * Find memory IDs within a time range using the timeline index.
   */
  findByTimeRange(
    start: string,
    end: string,
    cache: MemoryCacheInterface,
  ): string[] {
    const indexes = cache.getIndexes()
    const startTime = new Date(start).getTime()
    const endTime = new Date(end).getTime()

    return indexes.timeline
      .filter((entry) => {
        const entryTime = new Date(entry.time).getTime()
        return entryTime >= startTime && entryTime <= endTime
      })
      .map((entry) => entry.id)
  }

  /**
   * Traverse graph index to find memories linked to the given memory IDs.
   * Performs a single-hop traversal (direct links only).
   */
  findLinked(memoryIds: string[], cache: MemoryCacheInterface): string[] {
    const indexes = cache.getIndexes()
    const linkedIds = new Set<string>()

    for (const id of memoryIds) {
      const links = indexes.graph[id]
      if (links) {
        for (const linkedId of links) {
          if (!memoryIds.includes(linkedId)) {
            linkedIds.add(linkedId)
          }
        }
      }
    }

    return Array.from(linkedIds)
  }

  /**
   * Merge multiple ID arrays and remove duplicates.
   */
  mergeAndDedup(...idSets: string[][]): string[] {
    const merged = new Set<string>()
    for (const ids of idSets) {
      for (const id of ids) {
        merged.add(id)
      }
    }
    return Array.from(merged)
  }
}
