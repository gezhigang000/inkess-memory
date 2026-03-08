import { describe, it, expect, beforeEach, vi } from 'vitest'
import { PluginManager } from './plugin-manager.js'
import type { Memory, MemoryPlugin, PluginContext, Message } from '@inkess/memory-core'

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}

function makeMemory(id: string): Memory {
  return {
    id,
    type: 'fact',
    layer: 'working',
    content: `Content ${id}`,
    summary: `Summary ${id}`,
    source: { session_id: 'sess_001', timestamp: '2026-03-08T10:00:00Z', context_snippet: 'Test' },
    metadata: { entities: [], topics: [], confidence: 0.9, access_count: 0, last_accessed: '2026-03-08T10:00:00Z', decay_score: 1.0 },
    links: [],
    created_at: '2026-03-08T10:00:00Z',
    updated_at: '2026-03-08T10:00:00Z',
    version: 1,
    status: 'active',
  }
}

function makeCtx(): PluginContext {
  return {
    cache: { get: () => null, getAll: () => [], getByEntity: () => [], getByTopic: () => [], getByType: () => [], getByLayer: () => [], set: () => {}, delete: () => false, has: () => false, size: () => 0, getIndexes: () => ({ entities: {}, topics: {}, timeline: [], graph: {} }), updateIndexes: () => {} },
    llm: { generate: async () => 'test', generateJSON: async <T>(): Promise<T> => ({}) as T },
    logger: mockLogger,
    config: {},
    getPlugin: () => undefined,
  }
}

describe('PluginManager', () => {
  let pm: PluginManager

  beforeEach(() => {
    vi.clearAllMocks()
    pm = new PluginManager(mockLogger)
  })

  describe('register', () => {
    it('should register a plugin and retrieve it by name', () => {
      const plugin: MemoryPlugin = { name: 'test', version: '1.0' }
      pm.register(plugin)
      expect(pm.getPlugin('test')).toBe(plugin)
    })

    it('should skip duplicate registration', () => {
      const plugin: MemoryPlugin = { name: 'test', version: '1.0' }
      pm.register(plugin)
      pm.register(plugin)
      expect(pm.getPlugins()).toHaveLength(1)
      expect(mockLogger.warn).toHaveBeenCalled()
    })

    it('should return undefined for unregistered plugin', () => {
      expect(pm.getPlugin('nonexistent')).toBeUndefined()
    })
  })

  describe('lifecycle', () => {
    it('should call onInit on all plugins', async () => {
      const init1 = vi.fn()
      const init2 = vi.fn()
      pm.register({ name: 'p1', version: '1.0', onInit: init1 })
      pm.register({ name: 'p2', version: '1.0', onInit: init2 })
      await pm.init(makeCtx())
      expect(init1).toHaveBeenCalledOnce()
      expect(init2).toHaveBeenCalledOnce()
    })

    it('should call onClose on all plugins', async () => {
      const close1 = vi.fn()
      pm.register({ name: 'p1', version: '1.0', onClose: close1 })
      await pm.close(makeCtx())
      expect(close1).toHaveBeenCalledOnce()
    })

    it('should isolate plugin init errors', async () => {
      const failing = { name: 'bad', version: '1.0', onInit: vi.fn().mockRejectedValue(new Error('fail')) }
      const good = { name: 'good', version: '1.0', onInit: vi.fn() }
      pm.register(failing)
      pm.register(good)
      await pm.init(makeCtx())
      expect(good.onInit).toHaveBeenCalledOnce()
      expect(mockLogger.error).toHaveBeenCalled()
    })
  })

  describe('hooks', () => {
    it('runBeforeExtract should chain message transformations', async () => {
      pm.register({
        name: 'p1',
        version: '1.0',
        onBeforeExtract: async (msgs: Message[]) => [...msgs, { role: 'system' as const, content: 'injected' }],
      })
      const result = await pm.runBeforeExtract([{ role: 'user', content: 'hello' }], makeCtx())
      expect(result).toHaveLength(2)
      expect(result[1].content).toBe('injected')
    })

    it('runAfterExtract should chain memory transformations', async () => {
      pm.register({
        name: 'filter',
        version: '1.0',
        onAfterExtract: async (memories: Memory[]) => memories.filter(m => m.metadata.confidence > 0.5),
      })
      const m1 = makeMemory('mem_001')
      const m2 = { ...makeMemory('mem_002'), metadata: { ...makeMemory('mem_002').metadata, confidence: 0.3 } }
      const result = await pm.runAfterExtract([m1, m2], makeCtx())
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe('mem_001')
    })

    it('runBeforeSave should filter out null returns', async () => {
      pm.register({
        name: 'reject',
        version: '1.0',
        onBeforeSave: async () => null,
      })
      const result = await pm.runBeforeSave(makeMemory('mem_001'), makeCtx())
      expect(result).toBeNull()
    })

    it('runBeforeSave should pass through when no plugin rejects', async () => {
      pm.register({
        name: 'passthrough',
        version: '1.0',
        onBeforeSave: async (m: Memory) => m,
      })
      const mem = makeMemory('mem_001')
      const result = await pm.runBeforeSave(mem, makeCtx())
      expect(result).toEqual(mem)
    })

    it('runAfterSave should call all plugins', async () => {
      const fn1 = vi.fn()
      const fn2 = vi.fn()
      pm.register({ name: 'p1', version: '1.0', onAfterSave: fn1 })
      pm.register({ name: 'p2', version: '1.0', onAfterSave: fn2 })
      await pm.runAfterSave(makeMemory('mem_001'), makeCtx())
      expect(fn1).toHaveBeenCalledOnce()
      expect(fn2).toHaveBeenCalledOnce()
    })

    it('should isolate hook errors', async () => {
      pm.register({
        name: 'bad',
        version: '1.0',
        onAfterSave: vi.fn().mockRejectedValue(new Error('hook fail')),
      })
      pm.register({
        name: 'good',
        version: '1.0',
        onAfterSave: vi.fn(),
      })
      await pm.runAfterSave(makeMemory('mem_001'), makeCtx())
      expect(mockLogger.error).toHaveBeenCalled()
    })
  })

  describe('scheduled tasks', () => {
    it('should start and stop scheduled tasks', () => {
      const handler = vi.fn()
      pm.register({
        name: 'scheduler',
        version: '1.0',
        scheduledTasks: [{ name: 'task1', interval: 3600, handler }],
      })
      pm.startScheduledTasks(makeCtx())
      pm.stopScheduledTasks()
      // No error means it worked
    })
  })
})
