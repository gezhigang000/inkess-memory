import { Hono } from 'hono'
import type { AuthEnv } from '../middleware/auth.js'

/**
 * API Keys management routes (placeholder)
 * Full implementation in Phase 7 (multi-user isolation)
 */
export function createKeysRoutes(): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()

  /**
   * POST /api/v1/keys
   * Create a new API key (placeholder)
   */
  app.post('/', async (c) => {
    return c.json(
      { error: 'API key management is not yet implemented' },
      501,
    )
  })

  /**
   * GET /api/v1/keys
   * List all API keys (placeholder)
   */
  app.get('/', async (c) => {
    return c.json(
      { error: 'API key management is not yet implemented' },
      501,
    )
  })

  /**
   * DELETE /api/v1/keys/:id
   * Revoke an API key (placeholder)
   */
  app.delete('/:id', async (c) => {
    return c.json(
      { error: 'API key management is not yet implemented' },
      501,
    )
  })

  return app
}
