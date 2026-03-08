import { describe, it, expect } from 'vitest'
import { generateMemoryId, generateSessionId, generateApiKey, nowISO } from './utils.js'

describe('Utils', () => {
  describe('generateMemoryId', () => {
    it('should generate ID with mem_ prefix', () => {
      const id = generateMemoryId()
      expect(id).toMatch(/^mem_[a-f0-9-]{36}$/)
    })

    it('should generate unique IDs', () => {
      const id1 = generateMemoryId()
      const id2 = generateMemoryId()
      expect(id1).not.toBe(id2)
    })

    it('should generate 1000 unique IDs without collision', () => {
      const ids = new Set<string>()
      for (let i = 0; i < 1000; i++) {
        ids.add(generateMemoryId())
      }
      expect(ids.size).toBe(1000)
    })
  })

  describe('generateSessionId', () => {
    it('should generate ID with sess_ prefix', () => {
      const id = generateSessionId()
      expect(id).toMatch(/^sess_[a-f0-9-]{36}$/)
    })

    it('should generate unique IDs', () => {
      const id1 = generateSessionId()
      const id2 = generateSessionId()
      expect(id1).not.toBe(id2)
    })
  })

  describe('generateApiKey', () => {
    it('should generate key with imk_ prefix', () => {
      const key = generateApiKey()
      expect(key).toMatch(/^imk_[a-f0-9]{64}$/)
    })

    it('should generate unique keys', () => {
      const key1 = generateApiKey()
      const key2 = generateApiKey()
      expect(key1).not.toBe(key2)
    })
  })

  describe('nowISO', () => {
    it('should return a valid ISO string', () => {
      const iso = nowISO()
      expect(new Date(iso).toISOString()).toBe(iso)
    })

    it('should return approximately the current time', () => {
      const before = Date.now()
      const iso = nowISO()
      const after = Date.now()
      const time = new Date(iso).getTime()
      expect(time).toBeGreaterThanOrEqual(before)
      expect(time).toBeLessThanOrEqual(after)
    })
  })
})
