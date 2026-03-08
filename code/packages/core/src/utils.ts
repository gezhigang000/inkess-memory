import { randomBytes, randomUUID } from 'node:crypto'

export function generateMemoryId(): string {
  return `mem_${randomUUID()}`
}

export function generateSessionId(): string {
  return `sess_${randomUUID()}`
}

export function generateApiKey(): string {
  const random = randomBytes(32).toString('hex')
  return `imk_${random}`
}

export function nowISO(): string {
  return new Date().toISOString()
}
