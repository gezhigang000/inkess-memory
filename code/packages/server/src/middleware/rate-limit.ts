import { createMiddleware } from 'hono/factory'
import type { AuthEnv } from './auth.js'

interface RateLimitBucket {
  count: number
  resetAt: number
}

interface RateLimitConfig {
  maxRequests: number
  windowMs: number
}

const READ_LIMIT: RateLimitConfig = { maxRequests: 60, windowMs: 60_000 }
const WRITE_LIMIT: RateLimitConfig = { maxRequests: 10, windowMs: 60_000 }

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Separate buckets for read and write
const readBuckets = new Map<string, RateLimitBucket>()
const writeBuckets = new Map<string, RateLimitBucket>()

// Periodic cleanup of expired buckets (every 5 minutes)
const CLEANUP_INTERVAL = 5 * 60_000

function startCleanup(buckets: Map<string, RateLimitBucket>): void {
  setInterval(() => {
    const now = Date.now()
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key)
      }
    }
  }, CLEANUP_INTERVAL).unref()
}

let cleanupStarted = false

function ensureCleanup(): void {
  if (cleanupStarted) return
  cleanupStarted = true
  startCleanup(readBuckets)
  startCleanup(writeBuckets)
}

function checkLimit(
  buckets: Map<string, RateLimitBucket>,
  key: string,
  config: RateLimitConfig,
): { allowed: boolean; remaining: number; retryAfterMs: number } {
  const now = Date.now()
  let bucket = buckets.get(key)

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + config.windowMs }
    buckets.set(key, bucket)
  }

  bucket.count++

  if (bucket.count > config.maxRequests) {
    const retryAfterMs = bucket.resetAt - now
    return { allowed: false, remaining: 0, retryAfterMs }
  }

  return {
    allowed: true,
    remaining: config.maxRequests - bucket.count,
    retryAfterMs: 0,
  }
}

export const rateLimitMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  ensureCleanup()

  const keyHash = c.get('keyHash')
  if (!keyHash) {
    // If auth middleware hasn't run yet, skip rate limiting
    await next()
    return
  }

  const isWrite = WRITE_METHODS.has(c.req.method)
  const config = isWrite ? WRITE_LIMIT : READ_LIMIT
  const buckets = isWrite ? writeBuckets : readBuckets
  const bucketKey = `${keyHash}:${isWrite ? 'write' : 'read'}`

  const result = checkLimit(buckets, bucketKey, config)

  c.header('X-RateLimit-Limit', String(config.maxRequests))
  c.header('X-RateLimit-Remaining', String(result.remaining))

  if (!result.allowed) {
    const retryAfterSeconds = Math.ceil(result.retryAfterMs / 1000)
    c.header('Retry-After', String(retryAfterSeconds))
    return c.json(
      { error: 'Rate limit exceeded. Please try again later.' },
      429,
    )
  }

  await next()
})
