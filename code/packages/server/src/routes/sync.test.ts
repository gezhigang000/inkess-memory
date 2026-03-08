import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createApp } from '../app.js'
import { LocalStorageProvider } from '../storage/local.js'
import { createHash } from 'node:crypto'
import { rm } from 'node:fs/promises'

describe('Server API', () => {
  let app: ReturnType<typeof createApp>
  let storage: LocalStorageProvider
  const testApiKey = 'imk_test_key_12345678901234567890123456789012'
  let testKeyHash: string
  const testDataPath = './.test-data-' + Date.now()

  beforeEach(async () => {
    // Create fresh storage for each test
    storage = new LocalStorageProvider(testDataPath)
    app = createApp({ storage, disableRateLimit: true })

    // Generate key hash
    const salt = process.env.API_KEY_SALT || 'default-salt-change-in-production'
    testKeyHash = createHash('sha256').update(testApiKey + salt).digest('hex')
  })

  afterEach(async () => {
    // Clean up test data
    try {
      await rm(testDataPath, { recursive: true, force: true })
    } catch (err) {
      // Ignore cleanup errors
    }
  })

  describe('POST /api/v1/sync/pull', () => {
    it('should return empty data for new user', async () => {
      const res = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.memories).toEqual([])
      expect(data.deleted).toEqual([])
      expect(data.indexes).toBeDefined()
      expect(data.sync_token).toBeDefined()
    })

    it('should reject request without API key', async () => {
      const res = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })

      expect(res.status).toBe(401)
    })

    it('should return memories after push', async () => {
      // First push a memory
      const memory = {
        id: 'mem_test_001',
        type: 'fact',
        layer: 'long-term',
        content: 'Test memory',
        summary: 'Test',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 0,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 1.0,
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          created: [memory],
          updated: [],
          deleted: [],
          indexes: {
            entities: {},
            topics: {},
            timeline: [],
            graph: {},
          },
        }),
      })

      // Then pull
      const res = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.memories).toHaveLength(1)
      expect(data.memories[0].id).toBe('mem_test_001')
    })
  })

  describe('POST /api/v1/sync/push', () => {
    it('should accept valid memory', async () => {
      const memory = {
        id: 'mem_test_002',
        type: 'fact',
        layer: 'long-term',
        content: 'Valid memory',
        summary: 'Valid',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 0,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 1.0,
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          created: [memory],
          updated: [],
          deleted: [],
          indexes: {
            entities: {},
            topics: {},
            timeline: [],
            graph: {},
          },
        }),
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.sync_token).toBeDefined()
    })

    it('should reject invalid memory ID format', async () => {
      const memory = {
        id: 'invalid_id',  // Wrong format
        type: 'fact',
        layer: 'long-term',
        content: 'Test',
        summary: 'Test',
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 0,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 1.0,
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          created: [memory],
          updated: [],
          deleted: [],
          indexes: {
            entities: {},
            topics: {},
            timeline: [],
            graph: {},
          },
        }),
      })

      expect(res.status).toBe(400)
    })

    it('should reject batch over limit', async () => {
      const memories = Array.from({ length: 101 }, (_, i) => ({
        id: `mem_test_${i}`,
        type: 'fact',
        layer: 'long-term',
        content: `Memory ${i}`,
        summary: `Test ${i}`,
        source: {
          session_id: 'sess_001',
          timestamp: '2026-03-08T10:00:00Z',
          context_snippet: 'Test',
        },
        metadata: {
          entities: [],
          topics: [],
          confidence: 0.9,
          access_count: 0,
          last_accessed: '2026-03-08T10:00:00Z',
          decay_score: 1.0,
        },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }))

      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          created: memories,
          updated: [],
          deleted: [],
          indexes: {
            entities: {},
            topics: {},
            timeline: [],
            graph: {},
          },
        }),
      })

      expect(res.status).toBe(413)
    })
  })

  describe('GET /api/v1/stats', () => {
    it('should return stats', async () => {
      const res = await app.request('/api/v1/stats', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${testApiKey}`,
        },
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.total_memories).toBeDefined()
      expect(data.by_type).toBeDefined()
      expect(data.by_layer).toBeDefined()
    })

    it('should reject without auth', async () => {
      const res = await app.request('/api/v1/stats', {
        method: 'GET',
      })

      expect(res.status).toBe(401)
    })
  })

  describe('Push with updates and deletes', () => {
    const memory = {
      id: 'mem_upd_001',
      type: 'fact',
      layer: 'long-term',
      content: 'Original content',
      summary: 'Test',
      source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
      metadata: { entities: [], topics: [], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
      links: [],
      created_at: '2026-03-08T10:00:00Z',
      updated_at: '2026-03-08T10:00:00Z',
      version: 1,
      status: 'active',
    }

    it('should accept updated memory', async () => {
      // First create
      await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [memory], updated: [], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })

      // Then update
      const updated = { ...memory, content: 'Updated content', version: 2, updated_at: '2026-03-09T10:00:00Z' }
      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [], updated: [updated], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.conflicts).toBeUndefined()
    })

    it('should detect version conflict when pushing older version', async () => {
      // Create with version 2
      const v2 = { ...memory, version: 2, updated_at: '2026-03-09T10:00:00Z' }
      await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [v2], updated: [], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })

      // Try to update with version 1 (older)
      const stale = { ...memory, content: 'Stale update', version: 1 }
      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [], updated: [stale], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })

      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.conflicts).toHaveLength(1)
      expect(data.conflicts[0].memory_id).toBe('mem_upd_001')
      expect(data.conflicts[0].remote_version).toBe(2)
    })

    it('should process deletions', async () => {
      // Create first
      await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [memory], updated: [], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })

      // Delete
      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [], updated: [], deleted: ['mem_upd_001'], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })
      expect(res.status).toBe(200)

      // Verify deleted
      const pullRes = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const pullData = await pullRes.json() as any
      expect(pullData.memories.find((m: any) => m.id === 'mem_upd_001')).toBeUndefined()
    })
  })

  describe('Health and error endpoints', () => {
    it('GET /health should return ok', async () => {
      const res = await app.request('/health')
      expect(res.status).toBe(200)
      const data = await res.json() as any
      expect(data.status).toBe('ok')
    })

    it('GET /nonexistent should return 404', async () => {
      const res = await app.request('/nonexistent')
      expect(res.status).toBe(404)
    })
  })

  describe('Auth edge cases', () => {
    it('should reject non-Bearer auth header', async () => {
      const res = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: { 'Authorization': 'Basic dGVzdDp0ZXN0', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      expect(res.status).toBe(401)
    })

    it('should reject API key without imk_ prefix', async () => {
      const res = await app.request('/api/v1/sync/pull', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer invalid_key_12345', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      expect(res.status).toBe(401)
    })
  })

  describe('Push validation edge cases', () => {
    it('should reject memory with invalid type', async () => {
      const badMemory = {
        id: 'mem_bad_type',
        type: 'invalid_type',
        layer: 'long-term',
        content: 'Test',
        summary: 'Test',
        source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
        metadata: { entities: [], topics: [], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [badMemory], updated: [], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })
      expect(res.status).toBe(400)
    })

    it('should reject memory with invalid layer', async () => {
      const badMemory = {
        id: 'mem_bad_layer',
        type: 'fact',
        layer: 'invalid_layer',
        content: 'Test',
        summary: 'Test',
        source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
        metadata: { entities: [], topics: [], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
        links: [],
        created_at: '2026-03-08T10:00:00Z',
        updated_at: '2026-03-08T10:00:00Z',
        version: 1,
        status: 'active',
      }

      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [badMemory], updated: [], deleted: [], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })
      expect(res.status).toBe(400)
    })

    it('should reject push with invalid deleted ID format', async () => {
      const res = await app.request('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created: [], updated: [], deleted: ['bad_id_format'], indexes: { entities: {}, topics: {}, timeline: [], graph: {} } }),
      })
      expect(res.status).toBe(400)
    })
  })

  describe('Keys placeholder', () => {
    it('POST /api/v1/keys should return 501', async () => {
      const res = await app.request('/api/v1/keys', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${testApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      expect(res.status).toBe(501)
    })
  })
})
