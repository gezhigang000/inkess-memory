import type { IndexData } from '@inkess/memory-core'

/**
 * KV-based index storage
 * Supports: Cloudflare KV, Redis, or any key-value store
 */

export interface KVStore {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

export class KVIndexStorage {
  private kv: KVStore

  constructor(kv: KVStore) {
    this.kv = kv
  }

  private getIndexKey(keyHash: string, indexType: string): string {
    return `${keyHash}:index:${indexType}`
  }

  async getIndexes(keyHash: string): Promise<IndexData> {
    const [entityIndex, topicIndex, timeline, graph] = await Promise.all([
      this.kv.get(this.getIndexKey(keyHash, 'entity')),
      this.kv.get(this.getIndexKey(keyHash, 'topic')),
      this.kv.get(this.getIndexKey(keyHash, 'timeline')),
      this.kv.get(this.getIndexKey(keyHash, 'graph')),
    ])

    return {
      entity_index: entityIndex ? JSON.parse(entityIndex) : {},
      topic_index: topicIndex ? JSON.parse(topicIndex) : {},
      timeline: timeline ? JSON.parse(timeline) : [],
      graph: graph ? JSON.parse(graph) : {},
    }
  }

  async putIndexes(keyHash: string, indexes: IndexData): Promise<void> {
    await Promise.all([
      this.kv.put(this.getIndexKey(keyHash, 'entity'), JSON.stringify(indexes.entity_index)),
      this.kv.put(this.getIndexKey(keyHash, 'topic'), JSON.stringify(indexes.topic_index)),
      this.kv.put(this.getIndexKey(keyHash, 'timeline'), JSON.stringify(indexes.timeline)),
      this.kv.put(this.getIndexKey(keyHash, 'graph'), JSON.stringify(indexes.graph)),
    ])
  }

  async deleteIndexes(keyHash: string): Promise<void> {
    await Promise.all([
      this.kv.delete(this.getIndexKey(keyHash, 'entity')),
      this.kv.delete(this.getIndexKey(keyHash, 'topic')),
      this.kv.delete(this.getIndexKey(keyHash, 'timeline')),
      this.kv.delete(this.getIndexKey(keyHash, 'graph')),
    ])
  }
}

/**
 * Cloudflare KV adapter
 */
export class CloudflareKV implements KVStore {
  private namespace: KVNamespace

  constructor(namespace: KVNamespace) {
    this.namespace = namespace
  }

  async get(key: string): Promise<string | null> {
    return await this.namespace.get(key)
  }

  async put(key: string, value: string): Promise<void> {
    await this.namespace.put(key, value)
  }

  async delete(key: string): Promise<void> {
    await this.namespace.delete(key)
  }
}

interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

/**
 * Redis adapter (for self-hosted deployments)
 */
export class RedisKV implements KVStore {
  private client: RedisClient

  constructor(client: RedisClient) {
    this.client = client
  }

  async get(key: string): Promise<string | null> {
    return await this.client.get(key)
  }

  async put(key: string, value: string): Promise<void> {
    await this.client.set(key, value)
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key)
  }
}

interface RedisClient {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  del(key: string): Promise<void>
}
