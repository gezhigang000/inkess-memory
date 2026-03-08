import { createMiddleware } from 'hono/factory'
import { createHash } from 'node:crypto'
import { API_KEY_PREFIX } from '@inkess/memory-core'

export type AuthEnv = {
  Variables: {
    keyHash: string
  }
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

/**
 * Authentication middleware.
 * Validates the Bearer token format and sets the keyHash in context.
 *
 * In local dev mode, any key starting with the API_KEY_PREFIX is accepted.
 * In production, this would be replaced with proper key validation against a store.
 */
export const authMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const authHeader = c.req.header('Authorization')

  if (!authHeader) {
    return c.json({ error: 'Missing Authorization header' }, 401)
  }

  const parts = authHeader.split(' ')
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return c.json({ error: 'Invalid Authorization header format. Expected: Bearer <api_key>' }, 401)
  }

  const apiKey = parts[1]

  if (!apiKey.startsWith(API_KEY_PREFIX)) {
    return c.json({ error: `Invalid API key format. Key must start with "${API_KEY_PREFIX}"` }, 401)
  }

  const keyHash = sha256(apiKey)
  c.set('keyHash', keyHash)

  await next()
})
