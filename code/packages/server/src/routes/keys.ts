import { Hono } from 'hono'
import type { AuthEnv } from '../middleware/auth.js'

export function createKeysRoutes(): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()

  /**
   * POST /
   * Placeholder for key management. For now, returns info about the current key.
   */
  app.post('/', async (c) => {
    const keyHash = c.get('keyHash')
    return c.json({
      key_hash: keyHash,
      created_at: new Date().toISOString(),
      status: 'active',
    })
  })

  return app
}
