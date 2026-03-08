import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { StorageProvider } from './storage/interface.js'
import { authMiddleware, type AuthEnv } from './middleware/auth.js'
import { rateLimitMiddleware } from './middleware/rate-limit.js'
import { createSyncRoutes } from './routes/sync.js'
import { createStatsRoutes } from './routes/stats.js'
import { createKeysRoutes } from './routes/keys.js'

export interface CreateAppOptions {
  storage: StorageProvider
  /** Disable rate limiting (useful for tests). Default: false */
  disableRateLimit?: boolean
}

/**
 * Create the Hono application with the given storage provider.
 */
export function createApp(options: CreateAppOptions): Hono<AuthEnv> {
  const { storage } = options
  const app = new Hono<AuthEnv>()

  // ---- Global middleware ----

  // CORS
  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      exposeHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After'],
      maxAge: 86400,
    }),
  )

  // Health check (no auth required)
  app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }))

  // Auth + rate limiting for all /api/* routes
  app.use('/api/*', authMiddleware)
  if (!options.disableRateLimit) {
    app.use('/api/*', rateLimitMiddleware)
  }

  // ---- Routes ----

  app.route('/api/v1/sync', createSyncRoutes(storage))
  app.route('/api/v1/stats', createStatsRoutes(storage))
  app.route('/api/v1/keys', createKeysRoutes())

  // ---- Global error handler ----

  app.onError((err, c) => {
    const status = 'status' in err && typeof err.status === 'number' ? err.status : 500
    const message = err.message || 'Internal Server Error'

    if (status === 500) {
      console.error('[server error]', err)
    }

    return c.json({ error: message }, status as any)
  })

  // ---- 404 fallback ----

  app.notFound((c) => {
    return c.json({ error: 'Not Found' }, 404)
  })

  return app
}
