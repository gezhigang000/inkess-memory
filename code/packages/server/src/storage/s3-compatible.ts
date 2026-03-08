import type { Memory, IndexData } from '@inkess/memory-core'
import type { StorageProvider, SyncLogEntry, MemoryStats } from './interface.js'

/**
 * S3-compatible storage provider
 * Supports: Cloudflare R2, AWS S3, Aliyun OSS, MinIO
 */

export interface S3Config {
  endpoint: string          // e.g., 'https://s3.amazonaws.com' or 'https://oss-cn-hangzhou.aliyuncs.com'
  region: string            // e.g., 'us-east-1' or 'cn-hangzhou'
  bucket: string            // Bucket name
  accessKeyId: string       // Access key
  secretAccessKey: string   // Secret key
  pathStyle?: boolean       // Use path-style URLs (for MinIO/OSS)
}

export class S3CompatibleStorage implements StorageProvider {
  private config: S3Config

  constructor(config: S3Config) {
    this.config = config
  }

  private getMemoryPath(keyHash: string, memoryId: string): string {
    // Extract layer from memory ID or use default
    // Format: {keyHash}/memories/{layer}/{memoryId}.json
    return `${keyHash}/memories/long-term/facts/${memoryId}.json`
  }

  private getIndexPath(keyHash: string): string {
    return `${keyHash}/indexes/indexes.json`
  }

  private getSyncLogPath(keyHash: string): string {
    return `${keyHash}/meta/sync-log.json`
  }

  private getStatsPath(keyHash: string): string {
    return `${keyHash}/meta/stats.json`
  }

  async getMemory(keyHash: string, memoryId: string): Promise<Memory | null> {
    const path = this.getMemoryPath(keyHash, memoryId)
    try {
      const response = await this.s3Get(path)
      if (!response) return null
      return JSON.parse(response) as Memory
    } catch (err) {
      if ((err as any).statusCode === 404) return null
      throw err
    }
  }

  async listMemories(keyHash: string, since?: string): Promise<Memory[]> {
    const prefix = `${keyHash}/memories/`
    const keys = await this.s3List(prefix)

    const memories: Memory[] = []
    for (const key of keys) {
      try {
        const content = await this.s3Get(key)
        if (!content) continue
        const memory = JSON.parse(content) as Memory

        // Filter by timestamp if 'since' provided
        if (since && memory.updated_at < since) continue

        memories.push(memory)
      } catch (err) {
        console.error(`Failed to read memory from ${key}:`, err)
      }
    }

    return memories
  }

  async putMemory(keyHash: string, memory: Memory): Promise<void> {
    const path = this.getMemoryPath(keyHash, memory.id)
    await this.s3Put(path, JSON.stringify(memory, null, 2))
  }

  async deleteMemory(keyHash: string, memoryId: string): Promise<void> {
    const path = this.getMemoryPath(keyHash, memoryId)
    await this.s3Delete(path)
  }

  async getIndexes(keyHash: string): Promise<IndexData> {
    const path = this.getIndexPath(keyHash)
    try {
      const content = await this.s3Get(path)
      if (!content) {
        return {
          entity_index: {},
          topic_index: {},
          timeline: [],
          graph: {},
        }
      }
      return JSON.parse(content) as IndexData
    } catch (err) {
      if ((err as any).statusCode === 404) {
        return {
          entity_index: {},
          topic_index: {},
          timeline: [],
          graph: {},
        }
      }
      throw err
    }
  }

  async putIndexes(keyHash: string, indexes: IndexData): Promise<void> {
    const path = this.getIndexPath(keyHash)
    await this.s3Put(path, JSON.stringify(indexes, null, 2))
  }

  async getSyncLog(keyHash: string): Promise<SyncLogEntry[]> {
    const path = this.getSyncLogPath(keyHash)
    try {
      const content = await this.s3Get(path)
      if (!content) return []
      return JSON.parse(content) as SyncLogEntry[]
    } catch (err) {
      if ((err as any).statusCode === 404) return []
      throw err
    }
  }

  async appendSyncLog(keyHash: string, entry: SyncLogEntry): Promise<void> {
    const log = await this.getSyncLog(keyHash)
    log.push(entry)

    // Keep only last 1000 entries
    if (log.length > 1000) {
      log.splice(0, log.length - 1000)
    }

    const path = this.getSyncLogPath(keyHash)
    await this.s3Put(path, JSON.stringify(log, null, 2))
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

  // ===== S3 API Wrappers =====

  private async s3Get(key: string): Promise<string | null> {
    const url = this.buildUrl(key)
    const headers = await this.signRequest('GET', key)

    const response = await fetch(url, { method: 'GET', headers })

    if (response.status === 404) return null
    if (!response.ok) {
      throw new Error(`S3 GET failed: ${response.status} ${response.statusText}`)
    }

    return await response.text()
  }

  private async s3Put(key: string, content: string): Promise<void> {
    const url = this.buildUrl(key)
    const headers = await this.signRequest('PUT', key, content)

    const response = await fetch(url, {
      method: 'PUT',
      headers,
      body: content,
    })

    if (!response.ok) {
      throw new Error(`S3 PUT failed: ${response.status} ${response.statusText}`)
    }
  }

  private async s3Delete(key: string): Promise<void> {
    const url = this.buildUrl(key)
    const headers = await this.signRequest('DELETE', key)

    const response = await fetch(url, { method: 'DELETE', headers })

    if (!response.ok && response.status !== 404) {
      throw new Error(`S3 DELETE failed: ${response.status} ${response.statusText}`)
    }
  }

  private async s3List(prefix: string): Promise<string[]> {
    const url = this.buildUrl('', `?list-type=2&prefix=${encodeURIComponent(prefix)}`)
    const headers = await this.signRequest('GET', '')

    const response = await fetch(url, { method: 'GET', headers })

    if (!response.ok) {
      throw new Error(`S3 LIST failed: ${response.status} ${response.statusText}`)
    }

    const xml = await response.text()

    // Simple XML parsing for <Key> elements
    const keys: string[] = []
    const keyRegex = /<Key>([^<]+)<\/Key>/g
    let match
    while ((match = keyRegex.exec(xml)) !== null) {
      keys.push(match[1])
    }

    return keys
  }

  private buildUrl(key: string, query: string = ''): string {
    const { endpoint, bucket, pathStyle } = this.config

    if (pathStyle) {
      // Path-style: https://endpoint/bucket/key
      return `${endpoint}/${bucket}/${key}${query}`
    } else {
      // Virtual-hosted-style: https://bucket.endpoint/key
      const host = endpoint.replace('https://', '').replace('http://', '')
      const protocol = endpoint.startsWith('https') ? 'https' : 'http'
      return `${protocol}://${bucket}.${host}/${key}${query}`
    }
  }

  private async signRequest(
    method: string,
    key: string,
    body?: string
  ): Promise<Record<string, string>> {
    // AWS Signature Version 4
    // Simplified implementation - in production use @aws-sdk/signature-v4

    const { accessKeyId, secretAccessKey, region } = this.config
    const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
    const dateStamp = date.slice(0, 8)

    const headers: Record<string, string> = {
      'Host': this.buildUrl('').replace(/^https?:\/\//, '').replace(/\/$/, ''),
      'X-Amz-Date': date,
      'Content-Type': 'application/json',
    }

    if (body) {
      headers['Content-Length'] = String(body.length)
    }

    // TODO: Implement full AWS Signature V4
    // For now, return basic auth headers
    // In production, use @aws-sdk/client-s3 or similar

    headers['Authorization'] = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${dateStamp}/${region}/s3/aws4_request`

    return headers
  }
}
