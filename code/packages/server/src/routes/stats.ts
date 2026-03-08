import { Hono } from 'hono'
import type { AuthEnv } from '../middleware/auth.js'
import type { StorageProvider } from '../storage/interface.js'

export function createStatsRoutes(storage: StorageProvider): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()

  /**
   * GET /
   * Return memory statistics for the authenticated key.
   */
  app.get('/', async (c) => {
    const keyHash = c.get('keyHash')
    const stats = await storage.getStats(keyHash)
    return c.json(stats)
  })

  return app
}
