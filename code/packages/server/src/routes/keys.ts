import { Hono } from 'hono'
import { createHash, randomBytes } from 'node:crypto'
import type { AuthEnv } from '../middleware/auth.js'

interface APIKey {
  id: string
  key: string          // Only returned on creation
  key_hash: string
  name?: string
  created_at: string
  last_used?: string
  status: 'active' | 'revoked'
}

interface StoredAPIKey {
  id: string
  key_hash: string
  name?: string
  created_at: string
  last_used?: string
  status: 'active' | 'revoked'
}

export function createKeysRoutes(): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()

  /**
   * POST /api/v1/keys
   * Create a new API key
   */
  app.post('/', async (c) => {
    const body = await c.req.json().catch(() => ({}))
    const { name } = body

    // Generate API key: imk_ + 32 bytes hex
    const keyBytes = randomBytes(32)
    const key = `imk_${keyBytes.toString('hex')}`

    // Hash the key for storage
    const keyHash = hashAPIKey(key)

    const apiKey: StoredAPIKey = {
      id: `key_${randomBytes(16).toString('hex')}`,
      key_hash: keyHash,
      name: name || undefined,
      created_at: new Date().toISOString(),
      status: 'active',
    }

    // Store in KV or database
    const storage = c.get('storage')
    await storeAPIKey(storage, apiKey)

    // Return key only once (never stored in plain text)
    return c.json({
      id: apiKey.id,
      key: key,  // ⚠️ Only shown once
      key_hash: keyHash,
      name: apiKey.name,
      created_at: apiKey.created_at,
      status: apiKey.status,
    }, 201)
  })

  /**
   * GET /api/v1/keys
   * List all API keys for the authenticated user
   */
  app.get('/', async (c) => {
    const keyHash = c.get('keyHash')
    const storage = c.get('storage')

    const keys = await listAPIKeys(storage, keyHash)

    return c.json({
      keys: keys.map(k => ({
        id: k.id,
        key_hash: k.key_hash,
        name: k.name,
        created_at: k.created_at,
        last_used: k.last_used,
        status: k.status,
      })),
    })
  })

  /**
   * DELETE /api/v1/keys/:id
   * Revoke an API key
   */
  app.delete('/:id', async (c) => {
    const keyId = c.req.param('id')
    const keyHash = c.get('keyHash')
    const storage = c.get('storage')

    const key = await getAPIKey(storage, keyId)

    if (!key) {
      return c.json({ error: 'Key not found' }, 404)
    }

    // Verify ownership
    if (key.key_hash !== keyHash) {
      return c.json({ error: 'Unauthorized' }, 403)
    }

    // Revoke the key
    key.status = 'revoked'
    await storeAPIKey(storage, key)

    return c.json({ message: 'Key revoked', id: keyId })
  })

  return app
}

// ===== Helper Functions =====

function hashAPIKey(key: string): string {
  const salt = process.env.API_KEY_SALT || 'default-salt-change-in-production'
  return createHash('sha256').update(key + salt).digest('hex')
}

async function storeAPIKey(storage: any, key: StoredAPIKey): Promise<void> {
  // Store in a simple JSON file for now
  // In production, use KV or database
  const keysPath = `_system/api-keys/${key.id}.json`

  // Assuming storage has a generic put method
  if (typeof storage.putMemory === 'function') {
    // Hack: reuse putMemory for now, proper implementation would add putSystemData
    await storage.bucket?.put?.(keysPath, JSON.stringify(key, null, 2))
  }
}

async function getAPIKey(storage: any, keyId: string): Promise<StoredAPIKey | null> {
  const keysPath = `_system/api-keys/${keyId}.json`

  try {
    const object = await storage.bucket?.get?.(keysPath)
    if (!object) return null
    const text = await object.text()
    return JSON.parse(text) as StoredAPIKey
  } catch {
    return null
  }
}

async function listAPIKeys(storage: any, keyHash: string): Promise<StoredAPIKey[]> {
  // List all keys and filter by keyHash
  // In production, use proper indexing
  const prefix = '_system/api-keys/'

  try {
    const result = await storage.bucket?.list?.({ prefix })
    if (!result?.objects) return []

    const keys: StoredAPIKey[] = []
    for (const obj of result.objects) {
      const text = await obj.text()
      const key = JSON.parse(text) as StoredAPIKey
      if (key.key_hash === keyHash) {
        keys.push(key)
      }
    }
    return keys
  } catch {
    return []
  }
}
