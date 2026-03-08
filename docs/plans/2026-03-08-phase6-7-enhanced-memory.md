# Phase 6 & 7: Enhanced Memory Capabilities Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add decay, consolidation, graph retrieval, memory import/export, and middleware wrap to complete the Inkess Memory feature set.

**Architecture:** Two new plugins (decay, consolidation) follow the existing plugin pattern — each is a standalone package under `code/packages/plugins/`. Graph retrieval enhances the existing retrieval plugin. Import/export and wrap() are added to the SDK client. New MCP tools register alongside existing ones.

**Tech Stack:** TypeScript, Vitest, pnpm workspace monorepo, Hono (server), MCP SDK

---

## Phase 6 Tasks

### Task 1: Decay Plugin — Package Setup + Core Logic

**Files:**
- Create: `code/packages/plugins/decay/package.json`
- Create: `code/packages/plugins/decay/tsconfig.json`
- Create: `code/packages/plugins/decay/src/index.ts`
- Create: `code/packages/plugins/decay/src/plugin.ts`
- Create: `code/packages/plugins/decay/src/plugin.test.ts`

**Step 1: Create package scaffold**

`code/packages/plugins/decay/package.json`:
```json
{
  "name": "@inkess/plugin-decay",
  "version": "0.1.0",
  "description": "Memory decay based on forgetting curve",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch"
  },
  "dependencies": {
    "@inkess/memory-core": "workspace:*"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  },
  "files": ["dist"],
  "license": "MIT"
}
```

`code/packages/plugins/decay/tsconfig.json`:
```json
{
  "extends": "../../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"]
}
```

`code/packages/plugins/decay/src/index.ts`:
```typescript
export { decay } from './plugin.js'
export type { DecayConfig } from './plugin.js'
```

**Step 2: Write the failing test**

`code/packages/plugins/decay/src/plugin.test.ts`:
```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { decay } from './plugin.js'
import type { PluginContext, Memory } from '@inkess/memory-core'

function makeMemory(overrides: Partial<Memory> & { id: string }): Memory {
  return {
    type: 'fact',
    layer: 'long-term',
    content: 'Test',
    summary: 'Test',
    source: { session_id: 's1', timestamp: '2026-03-01T00:00:00Z', context_snippet: '' },
    metadata: {
      entities: [], topics: [], confidence: 0.9,
      access_count: 0, last_accessed: '2026-03-01T00:00:00Z', decay_score: 1.0,
    },
    links: [],
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    version: 1,
    status: 'active',
    ...overrides,
  }
}

describe('DecayPlugin', () => {
  let mockMemories: Memory[]
  let mockContext: PluginContext

  beforeEach(() => {
    mockMemories = []
    mockContext = {
      cache: {
        get: (id: string) => mockMemories.find(m => m.id === id) ?? null,
        getAll: () => mockMemories,
        getByEntity: () => [],
        getByTopic: () => [],
        getByType: () => [],
        getByLayer: () => [],
        set: (memory: Memory) => {
          const idx = mockMemories.findIndex(m => m.id === memory.id)
          if (idx >= 0) mockMemories[idx] = memory
          else mockMemories.push(memory)
        },
        delete: (id: string) => {
          const idx = mockMemories.findIndex(m => m.id === id)
          if (idx >= 0) { mockMemories.splice(idx, 1); return true }
          return false
        },
        has: () => false,
        size: () => mockMemories.length,
        getIndexes: () => ({ entities: {}, topics: {}, timeline: [], graph: {} }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => '',
        generateJSON: async <T>(): Promise<T> => ([] as T),
      },
      logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
      config: {},
      getPlugin: () => undefined,
    }
  })

  describe('decay method', () => {
    it('should recalculate decay scores for all active memories', async () => {
      // Memory last accessed 30 days ago with 0 accesses — should decay significantly
      mockMemories.push(makeMemory({
        id: 'mem_old',
        metadata: {
          entities: [], topics: [], confidence: 0.9,
          access_count: 0,
          last_accessed: new Date(Date.now() - 30 * 86400000).toISOString(),
          decay_score: 1.0,
        },
      }))

      // Memory last accessed 1 day ago with many accesses — should barely decay
      mockMemories.push(makeMemory({
        id: 'mem_recent',
        metadata: {
          entities: [], topics: [], confidence: 0.95,
          access_count: 50,
          last_accessed: new Date(Date.now() - 1 * 86400000).toISOString(),
          decay_score: 1.0,
        },
      }))

      const plugin = decay()
      await plugin.methods!.decay(mockContext)

      const old = mockContext.cache.get('mem_old')!
      const recent = mockContext.cache.get('mem_recent')!

      // Old, unaccessed memory should have lower decay score
      expect(old.metadata.decay_score).toBeLessThan(0.5)
      // Recent, frequently accessed memory should remain high
      expect(recent.metadata.decay_score).toBeGreaterThan(0.7)
    })

    it('should archive memories with decay_score below threshold', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_decayed',
        layer: 'long-term',
        metadata: {
          entities: [], topics: [], confidence: 0.5,
          access_count: 0,
          last_accessed: new Date(Date.now() - 90 * 86400000).toISOString(),
          decay_score: 1.0,
        },
      }))

      const plugin = decay({ archiveThreshold: 0.1 })
      await plugin.methods!.decay(mockContext)

      const mem = mockContext.cache.get('mem_decayed')!
      expect(mem.layer).toBe('archive')
      expect(mem.status).toBe('archived')
    })

    it('should not decay working memory', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_working',
        layer: 'working',
        metadata: {
          entities: [], topics: [], confidence: 0.9,
          access_count: 0,
          last_accessed: new Date(Date.now() - 30 * 86400000).toISOString(),
          decay_score: 1.0,
        },
      }))

      const plugin = decay()
      await plugin.methods!.decay(mockContext)

      const mem = mockContext.cache.get('mem_working')!
      expect(mem.metadata.decay_score).toBe(1.0)
    })

    it('should not decay already archived memories', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_archived',
        layer: 'archive',
        status: 'archived',
      }))

      const plugin = decay()
      await plugin.methods!.decay(mockContext)

      const mem = mockContext.cache.get('mem_archived')!
      expect(mem.metadata.decay_score).toBe(1.0)
    })
  })

  describe('scheduled task', () => {
    it('should register a scheduled decay task', () => {
      const plugin = decay({ decayIntervalHours: 6 })
      expect(plugin.scheduledTasks).toHaveLength(1)
      expect(plugin.scheduledTasks![0].name).toBe('decay')
      expect(plugin.scheduledTasks![0].interval).toBe(6 * 3600)
    })
  })
})
```

**Step 3: Run test to verify it fails**

Run: `cd code && pnpm install && pnpm vitest run packages/plugins/decay/src/plugin.test.ts`
Expected: FAIL — module `./plugin.js` not found

**Step 4: Write the implementation**

`code/packages/plugins/decay/src/plugin.ts`:
```typescript
import type { Memory, MemoryPlugin, PluginContext } from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'

export interface DecayConfig {
  /** Decay rate lambda for the exponential formula. Default: 0.05 */
  decayLambda?: number
  /** Decay score below which memories are archived. Default: 0.1 */
  archiveThreshold?: number
  /** How often to run decay in hours. Default: 12 */
  decayIntervalHours?: number
}

/**
 * Calculate decay score using a forgetting curve formula:
 *   decay_score = confidence × recency_factor × access_factor
 *
 * recency_factor = e^(-lambda × days_since_last_access)
 * access_factor  = log(1 + access_count) / log(1 + max_access_count)  [normalized, min 0.1]
 */
function computeDecayScore(
  memory: Memory,
  maxAccessCount: number,
  lambda: number,
): number {
  const daysSinceAccess =
    (Date.now() - new Date(memory.metadata.last_accessed).getTime()) / 86_400_000

  const recencyFactor = Math.exp(-lambda * daysSinceAccess)

  const accessFactor = maxAccessCount > 0
    ? Math.max(0.1, Math.log(1 + memory.metadata.access_count) / Math.log(1 + maxAccessCount))
    : 0.1

  return memory.metadata.confidence * recencyFactor * accessFactor
}

export function decay(config?: DecayConfig): MemoryPlugin {
  const lambda = config?.decayLambda ?? 0.05
  const archiveThreshold = config?.archiveThreshold ?? 0.1
  const intervalHours = config?.decayIntervalHours ?? 12

  const runDecay = async (ctx: PluginContext): Promise<void> => {
    const allMemories = ctx.cache.getAll().filter(
      (m) => m.status === 'active' && m.layer !== 'working' && m.layer !== 'archive',
    )

    if (allMemories.length === 0) return

    const maxAccessCount = Math.max(...allMemories.map((m) => m.metadata.access_count), 1)

    const now = nowISO()
    let archivedCount = 0

    for (const memory of allMemories) {
      const newScore = computeDecayScore(memory, maxAccessCount, lambda)

      if (newScore < archiveThreshold) {
        // Archive this memory
        ctx.cache.set({
          ...memory,
          metadata: { ...memory.metadata, decay_score: newScore },
          layer: 'archive',
          status: 'archived',
          updated_at: now,
        })
        archivedCount++
      } else if (Math.abs(newScore - memory.metadata.decay_score) > 0.001) {
        // Update decay score
        ctx.cache.set({
          ...memory,
          metadata: { ...memory.metadata, decay_score: newScore },
          updated_at: now,
        })
      }
    }

    ctx.logger.info(
      `Decay complete: ${allMemories.length} memories processed, ${archivedCount} archived`,
    )
  }

  return {
    name: 'decay',
    version: '0.1.0',
    description: 'Memory decay based on forgetting curve',

    methods: {
      decay: async (ctx: PluginContext): Promise<void> => {
        await runDecay(ctx)
      },
    },

    scheduledTasks: [
      {
        name: 'decay',
        interval: intervalHours * 3600,
        handler: runDecay,
      },
    ],
  }
}
```

**Step 5: Run tests and verify they pass**

Run: `cd code && pnpm install && pnpm vitest run packages/plugins/decay/src/plugin.test.ts`
Expected: PASS — all 5 tests

**Step 6: Build to verify TypeScript compiles**

Run: `cd code && pnpm --filter @inkess/plugin-decay build`
Expected: success

**Step 7: Commit**

```
feat: add @inkess/plugin-decay — memory decay based on forgetting curve
```

---

### Task 2: Consolidation Plugin — Package Setup + Core Logic

**Files:**
- Create: `code/packages/plugins/consolidation/package.json`
- Create: `code/packages/plugins/consolidation/tsconfig.json`
- Create: `code/packages/plugins/consolidation/src/index.ts`
- Create: `code/packages/plugins/consolidation/src/plugin.ts`
- Create: `code/packages/plugins/consolidation/src/prompts.ts`
- Create: `code/packages/plugins/consolidation/src/plugin.test.ts`

**Step 1: Create package scaffold**

`code/packages/plugins/consolidation/package.json` — same structure as decay, name `@inkess/plugin-consolidation`

`code/packages/plugins/consolidation/tsconfig.json` — same as decay

`code/packages/plugins/consolidation/src/index.ts`:
```typescript
export { consolidation } from './plugin.js'
export type { ConsolidationConfig } from './plugin.js'
```

**Step 2: Write the failing test**

`code/packages/plugins/consolidation/src/plugin.test.ts`:
```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { consolidation } from './plugin.js'
import type { PluginContext, Memory } from '@inkess/memory-core'

function makeMemory(overrides: Partial<Memory> & { id: string }): Memory {
  return {
    type: 'fact',
    layer: 'short-term',
    content: 'Test',
    summary: 'Test',
    source: { session_id: 's1', timestamp: '2026-03-01T00:00:00Z', context_snippet: '' },
    metadata: {
      entities: [], topics: [], confidence: 0.9,
      access_count: 0, last_accessed: '2026-03-01T00:00:00Z', decay_score: 1.0,
    },
    links: [],
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    version: 1,
    status: 'active',
    ...overrides,
  }
}

describe('ConsolidationPlugin', () => {
  let mockMemories: Memory[]
  let mockContext: PluginContext

  beforeEach(() => {
    mockMemories = []
    mockContext = {
      cache: {
        get: (id: string) => mockMemories.find(m => m.id === id) ?? null,
        getAll: () => mockMemories,
        getByEntity: () => [],
        getByTopic: () => [],
        getByType: () => [],
        getByLayer: (layer: string) => mockMemories.filter(m => m.layer === layer),
        set: (memory: Memory) => {
          const idx = mockMemories.findIndex(m => m.id === memory.id)
          if (idx >= 0) mockMemories[idx] = memory
          else mockMemories.push(memory)
        },
        delete: (id: string) => {
          const idx = mockMemories.findIndex(m => m.id === id)
          if (idx >= 0) { mockMemories.splice(idx, 1); return true }
          return false
        },
        has: () => false,
        size: () => mockMemories.length,
        getIndexes: () => ({ entities: {}, topics: {}, timeline: [], graph: {} }),
        updateIndexes: () => {},
      },
      llm: {
        generate: async () => '',
        generateJSON: async <T>(prompt: string): Promise<T> => {
          // Mock consolidation: promote everything, merge nothing
          if (prompt.includes('consolidat') || prompt.includes('Consolidat')) {
            return {
              promote: mockMemories
                .filter(m => m.layer === 'short-term' && m.status === 'active')
                .map(m => m.id),
              merge: [],
              discard: [],
            } as T
          }
          return { promote: [], merge: [], discard: [] } as T
        },
      },
      logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
      config: {},
      getPlugin: () => undefined,
    }
  })

  describe('consolidate method', () => {
    it('should promote short-term memories to long-term', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_st_001',
        layer: 'short-term',
        content: 'User prefers dark mode',
        created_at: new Date(Date.now() - 25 * 3600000).toISOString(),
      }))

      const plugin = consolidation({ minAgeHours: 24 })
      await plugin.methods!.consolidate(mockContext)

      const mem = mockContext.cache.get('mem_st_001')!
      expect(mem.layer).toBe('long-term')
    })

    it('should not consolidate memories younger than minAgeHours', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_new',
        layer: 'short-term',
        content: 'Fresh memory',
        created_at: new Date().toISOString(),
      }))

      const plugin = consolidation({ minAgeHours: 24 })
      await plugin.methods!.consolidate(mockContext)

      const mem = mockContext.cache.get('mem_new')!
      expect(mem.layer).toBe('short-term')
    })

    it('should handle LLM errors gracefully', async () => {
      mockMemories.push(makeMemory({
        id: 'mem_err',
        layer: 'short-term',
        created_at: new Date(Date.now() - 25 * 3600000).toISOString(),
      }))

      mockContext.llm.generateJSON = async () => { throw new Error('LLM error') }

      const plugin = consolidation({ minAgeHours: 24 })
      // Should not throw
      await plugin.methods!.consolidate(mockContext)

      // Memory should remain unchanged
      const mem = mockContext.cache.get('mem_err')!
      expect(mem.layer).toBe('short-term')
    })

    it('should handle empty short-term layer', async () => {
      const plugin = consolidation()
      await plugin.methods!.consolidate(mockContext)
      // No errors, nothing to do
    })
  })

  describe('scheduled task', () => {
    it('should register a consolidation scheduled task', () => {
      const plugin = consolidation({ consolidationIntervalHours: 12 })
      expect(plugin.scheduledTasks).toHaveLength(1)
      expect(plugin.scheduledTasks![0].name).toBe('consolidation')
      expect(plugin.scheduledTasks![0].interval).toBe(12 * 3600)
    })
  })
})
```

**Step 3: Run test to verify it fails**

Run: `cd code && pnpm install && pnpm vitest run packages/plugins/consolidation/src/plugin.test.ts`
Expected: FAIL

**Step 4: Write the implementation**

`code/packages/plugins/consolidation/src/prompts.ts`:
```typescript
export const CONSOLIDATION_SYSTEM_PROMPT = `You are a memory consolidation assistant. Your job is to review short-term memories and decide which should be promoted to long-term storage, which can be merged together, and which should be discarded.

Rules:
- Promote: Memory contains stable, reusable knowledge (facts, preferences, patterns)
- Merge: Two or more memories convey the same information — pick the best one, discard duplicates
- Discard: Memory is trivial, temporary, or already captured by another memory`

export const CONSOLIDATION_SCHEMA = {
  type: 'object',
  properties: {
    promote: {
      type: 'array',
      items: { type: 'string' },
      description: 'Memory IDs to promote to long-term',
    },
    merge: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          keep: { type: 'string', description: 'Memory ID to keep (best version)' },
          discard: { type: 'array', items: { type: 'string' }, description: 'Memory IDs to discard (duplicates)' },
        },
        required: ['keep', 'discard'],
      },
      description: 'Groups of memories to merge',
    },
    discard: {
      type: 'array',
      items: { type: 'string' },
      description: 'Memory IDs to discard (trivial or redundant)',
    },
  },
  required: ['promote', 'merge', 'discard'],
}

export function buildConsolidationPrompt(
  memories: Array<{ id: string; content: string; summary: string; type: string; confidence: number }>,
): string {
  const list = memories
    .map((m) => `- [${m.id}] (${m.type}, confidence=${m.confidence}): ${m.summary}`)
    .join('\n')

  return `Review these short-term memories and decide how to consolidate them:\n\n${list}\n\nReturn a JSON object with promote/merge/discard arrays.`
}
```

`code/packages/plugins/consolidation/src/plugin.ts`:
```typescript
import type { Memory, MemoryPlugin, PluginContext } from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'
import {
  CONSOLIDATION_SCHEMA,
  CONSOLIDATION_SYSTEM_PROMPT,
  buildConsolidationPrompt,
} from './prompts.js'

export interface ConsolidationConfig {
  /** Minimum age in hours before a short-term memory is eligible for consolidation. Default: 24 */
  minAgeHours?: number
  /** How often to run consolidation automatically in hours. Default: 24 */
  consolidationIntervalHours?: number
  /** Maximum number of memories to consolidate per batch. Default: 50 */
  batchSize?: number
}

interface ConsolidationResult {
  promote: string[]
  merge: Array<{ keep: string; discard: string[] }>
  discard: string[]
}

export function consolidation(config?: ConsolidationConfig): MemoryPlugin {
  const minAgeHours = config?.minAgeHours ?? 24
  const intervalHours = config?.consolidationIntervalHours ?? 24
  const batchSize = config?.batchSize ?? 50

  const runConsolidation = async (ctx: PluginContext): Promise<void> => {
    const now = Date.now()
    const minAgeMs = minAgeHours * 3600_000

    // Get eligible short-term memories
    const candidates = ctx.cache
      .getAll()
      .filter(
        (m) =>
          m.layer === 'short-term' &&
          m.status === 'active' &&
          now - new Date(m.created_at).getTime() >= minAgeMs,
      )
      .slice(0, batchSize)

    if (candidates.length === 0) {
      ctx.logger.debug('No short-term memories eligible for consolidation')
      return
    }

    ctx.logger.info(`Consolidating ${candidates.length} short-term memories`)

    // Ask LLM to evaluate
    let result: ConsolidationResult
    try {
      const prompt = buildConsolidationPrompt(
        candidates.map((m) => ({
          id: m.id,
          content: m.content,
          summary: m.summary,
          type: m.type,
          confidence: m.metadata.confidence,
        })),
      )
      result = await ctx.llm.generateJSON<ConsolidationResult>(
        prompt,
        CONSOLIDATION_SCHEMA,
        { systemPrompt: CONSOLIDATION_SYSTEM_PROMPT, temperature: 0.2 },
      )
    } catch (err) {
      ctx.logger.warn(
        `Consolidation LLM call failed: ${err instanceof Error ? err.message : String(err)}`,
      )
      return
    }

    const nowISO_ = nowISO()
    const candidateIds = new Set(candidates.map((m) => m.id))

    // Promote
    for (const id of result.promote ?? []) {
      if (!candidateIds.has(id)) continue
      const memory = ctx.cache.get(id)
      if (!memory) continue
      ctx.cache.set({
        ...memory,
        layer: 'long-term',
        updated_at: nowISO_,
      })
    }

    // Merge — keep winner, deprecate losers
    for (const group of result.merge ?? []) {
      if (!candidateIds.has(group.keep)) continue
      const keeper = ctx.cache.get(group.keep)
      if (!keeper) continue

      // Promote the keeper
      ctx.cache.set({ ...keeper, layer: 'long-term', updated_at: nowISO_ })

      for (const discardId of group.discard) {
        if (!candidateIds.has(discardId)) continue
        const mem = ctx.cache.get(discardId)
        if (!mem) continue
        ctx.cache.set({
          ...mem,
          status: 'deprecated',
          layer: 'archive',
          updated_at: nowISO_,
        })
      }
    }

    // Discard
    for (const id of result.discard ?? []) {
      if (!candidateIds.has(id)) continue
      const mem = ctx.cache.get(id)
      if (!mem) continue
      ctx.cache.set({
        ...mem,
        status: 'deprecated',
        layer: 'archive',
        updated_at: nowISO_,
      })
    }

    ctx.logger.info(
      `Consolidation complete: ${result.promote?.length ?? 0} promoted, ` +
        `${result.merge?.length ?? 0} merged, ${result.discard?.length ?? 0} discarded`,
    )
  }

  return {
    name: 'consolidation',
    version: '0.1.0',
    description: 'Consolidate short-term memories into long-term storage',

    methods: {
      consolidate: async (ctx: PluginContext): Promise<void> => {
        await runConsolidation(ctx)
      },
    },

    scheduledTasks: [
      {
        name: 'consolidation',
        interval: intervalHours * 3600,
        handler: runConsolidation,
      },
    ],
  }
}
```

**Step 5: Run tests and verify they pass**

Run: `cd code && pnpm install && pnpm vitest run packages/plugins/consolidation/src/plugin.test.ts`
Expected: PASS — all 5 tests

**Step 6: Build**

Run: `cd code && pnpm --filter @inkess/plugin-consolidation build`
Expected: success

**Step 7: Commit**

```
feat: add @inkess/plugin-consolidation — short-term to long-term memory promotion
```

---

### Task 3: MCP Server — Register Decay + Consolidation Tools

**Files:**
- Modify: `code/packages/mcp/src/server.ts` (loadPlugins function)
- Create: `code/packages/mcp/src/tools/decay.ts`
- Create: `code/packages/mcp/src/tools/consolidate.ts`
- Modify: `code/packages/mcp/src/tools/index.ts`
- Modify: `code/packages/mcp/package.json` (add optional deps)

**Step 1: Write decay MCP tool**

`code/packages/mcp/src/tools/decay.ts`:
```typescript
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerDecayTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_decay',
    'Run memory decay to recalculate importance scores and archive forgotten memories',
    {},
    async () => {
      try {
        await memory.decay()
        const stats = memory.stats()
        return {
          content: [{
            type: 'text' as const,
            text: `Decay complete. ${stats.total} memories remaining (${stats.byLayer['archive'] ?? 0} archived).`,
          }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Decay failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
```

`code/packages/mcp/src/tools/consolidate.ts`:
```typescript
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerConsolidateTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_consolidate',
    'Consolidate short-term memories into long-term storage',
    {},
    async () => {
      try {
        await memory.consolidate()
        const stats = memory.stats()
        return {
          content: [{
            type: 'text' as const,
            text: `Consolidation complete. ${stats.total} total memories. By layer: ${JSON.stringify(stats.byLayer)}`,
          }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Consolidation failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
```

**Step 2: Update index exports and server registration**

Update `code/packages/mcp/src/tools/index.ts` to export the two new register functions.

Update `code/packages/mcp/src/server.ts` `loadPlugins` to try-import `@inkess/plugin-decay` and `@inkess/plugin-consolidation`. Update `createServer` to call `registerDecayTool` and `registerConsolidateTool`.

**Step 3: Build and verify**

Run: `cd code && pnpm build`
Expected: success

**Step 4: Commit**

```
feat: add memory_decay and memory_consolidate MCP tools
```

---

### Task 4: Graph Retrieval Enhancement

The retrieval plugin already has `findLinked()` (single-hop graph traversal). This task adds a `memory_graph` MCP tool for explicit graph exploration, and makes graph index maintained by the conflict/extraction plugins automatically.

**Files:**
- Create: `code/packages/mcp/src/tools/graph.ts`
- Modify: `code/packages/mcp/src/tools/index.ts`
- Modify: `code/packages/mcp/src/server.ts`

**Step 1: Write graph MCP tool**

`code/packages/mcp/src/tools/graph.ts`:
```typescript
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'
import type { Memory } from '@inkess/memory-core'
import { z } from 'zod'

export function registerGraphTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_graph',
    'Explore memory relationships — find memories linked to a given memory ID',
    {
      memory_id: z.string().describe('The memory ID to explore connections for'),
      depth: z.number().int().min(1).max(3).optional().describe('How many hops to traverse (default: 1, max: 3)'),
    },
    async ({ memory_id, depth }) => {
      try {
        const rootMemory = memory.get(memory_id)
        if (!rootMemory) {
          return {
            content: [{ type: 'text' as const, text: `Memory "${memory_id}" not found.` }],
          }
        }

        const maxDepth = depth ?? 1
        const visited = new Set<string>([memory_id])
        let frontier = [memory_id]
        const layers: Array<{ depth: number; memories: Memory[] }> = []

        for (let d = 1; d <= maxDepth; d++) {
          const nextFrontier: string[] = []
          const depthMemories: Memory[] = []

          for (const id of frontier) {
            const mem = memory.get(id)
            if (!mem) continue
            for (const linkedId of mem.links) {
              if (!visited.has(linkedId)) {
                visited.add(linkedId)
                nextFrontier.push(linkedId)
                const linked = memory.get(linkedId)
                if (linked) depthMemories.push(linked)
              }
            }
          }

          if (depthMemories.length > 0) {
            layers.push({ depth: d, memories: depthMemories })
          }
          frontier = nextFrontier
          if (frontier.length === 0) break
        }

        if (layers.length === 0) {
          return {
            content: [{ type: 'text' as const, text: `Memory "${memory_id}" has no linked memories.` }],
          }
        }

        const lines = [`Root: [${rootMemory.type}] ${rootMemory.summary} (${memory_id})\n`]
        for (const layer of layers) {
          lines.push(`--- Depth ${layer.depth} (${layer.memories.length} memories) ---`)
          for (const m of layer.memories) {
            lines.push(`  [${m.type}] ${m.summary}`)
            lines.push(`    ID: ${m.id} | Confidence: ${(m.metadata.confidence * 100).toFixed(0)}%`)
          }
        }

        return {
          content: [{ type: 'text' as const, text: lines.join('\n') }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Graph exploration failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
```

**Step 2: Register in server**

Update `tools/index.ts` and `server.ts` to include `registerGraphTool`.

**Step 3: Build and test**

Run: `cd code && pnpm build`
Expected: success

**Step 4: Commit**

```
feat: add memory_graph MCP tool for relationship exploration
```

---

## Phase 7 Tasks

### Task 5: Memory Import/Export

**Files:**
- Modify: `code/packages/sdk/src/client.ts` (add `export()` and `import()` methods)
- Create: `code/packages/mcp/src/tools/export.ts`
- Modify: `code/packages/mcp/src/tools/index.ts`
- Modify: `code/packages/mcp/src/server.ts`
- Test: `code/tests/integration.test.ts` (add import/export tests)

**Step 1: Write failing tests in integration test**

Add to `code/tests/integration.test.ts`:
```typescript
it('should export and import memories', async () => {
  await memory.init()

  await memory.save({ content: 'Export test 1', type: 'fact' })
  await memory.save({ content: 'Export test 2', type: 'episode' })

  const exported = memory.export()
  expect(exported.memories).toHaveLength(2)
  expect(exported.version).toBe('1.0')

  // Create fresh instance
  const cacheDir = TEST_CACHE_DIR + '-export'
  const memory2 = new InkessMemory({
    server: { apiKey: TEST_API_KEY, endpoint: FAKE_ENDPOINT },
    llm: { provider: 'custom', baseURL: 'http://unused' },
    cache: { diskPath: cacheDir },
    options: { syncInterval: 0 },
    plugins: [],
  })
  ;(memory2 as any).llm = new MockLLMProvider()
  await memory2.init()

  const importResult = memory2.import(exported)
  expect(importResult.imported).toBe(2)
  expect(memory2.stats().total).toBe(2)

  await memory2.close()
  await rm(cacheDir, { recursive: true, force: true })
})
```

**Step 2: Run test to verify it fails**

Run: `cd code && pnpm vitest run tests/integration.test.ts`
Expected: FAIL — `memory.export is not a function`

**Step 3: Implement export/import on InkessMemory**

Add to `code/packages/sdk/src/client.ts`:
```typescript
export interface ExportData {
  version: '1.0'
  exported_at: string
  memories: Memory[]
  indexes: IndexData
}

export interface ImportResult {
  imported: number
  skipped: number
}

// In InkessMemory class:

export(): ExportData {
  this.ensureInitialized()
  return {
    version: '1.0',
    exported_at: nowISO(),
    memories: this.cache.getAll(),
    indexes: this.cache.getIndexes(),
  }
}

import(data: ExportData): ImportResult {
  this.ensureInitialized()
  let imported = 0
  let skipped = 0

  for (const memory of data.memories) {
    if (this.cache.has(memory.id)) {
      skipped++
    } else {
      this.cache.set(memory)
      this.syncQueue.pushCreated(memory)
      imported++
    }
  }

  if (data.indexes) {
    this.cache.updateIndexes(data.indexes)
  }

  return { imported, skipped }
}
```

**Step 4: Write MCP export tool**

`code/packages/mcp/src/tools/export.ts`:
```typescript
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerExportTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_export',
    'Export all memories as JSON for backup or transfer',
    {},
    async () => {
      try {
        const data = memory.export()
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(data, null, 2),
          }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Export failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
```

**Step 5: Register tool, run tests, build**

Run: `cd code && pnpm build && pnpm test`
Expected: all pass

**Step 6: Commit**

```
feat: add memory import/export with MCP tool
```

---

### Task 6: Middleware Wrap Mode

**Files:**
- Modify: `code/packages/sdk/src/client.ts` (add `wrap()` method)
- Test: `code/packages/sdk/src/client.test.ts` (new test file)

**Step 1: Write failing test**

`code/packages/sdk/src/client.test.ts` — test wrap function:
```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { InkessMemory } from './client.js'
import type { LLMProviderInterface, GenerateOptions } from '@inkess/memory-core'

class MockLLMProvider implements LLMProviderInterface {
  async generate(): Promise<string> { return 'mock' }
  async generateJSON<T>(): Promise<T> { return [] as T }
}

describe('InkessMemory.wrap()', () => {
  let memory: InkessMemory

  beforeEach(async () => {
    memory = new InkessMemory({
      server: { apiKey: 'imk_test_key_wrap_1234567890abcdef1234567890abcdef', endpoint: 'http://localhost:19999' },
      llm: { provider: 'custom', baseURL: 'http://unused' },
      cache: { diskPath: '.test-wrap-' + Date.now() },
      options: { syncInterval: 0 },
      plugins: [],
    })
    ;(memory as any).llm = new MockLLMProvider()
    await memory.init()
  })

  afterEach(async () => {
    await memory.close()
    const { rm } = await import('node:fs/promises')
    await rm((memory as any).diskCache.basePath, { recursive: true, force: true })
  })

  it('should return a wrapped function that injects memories into messages', async () => {
    // Save a memory first
    await memory.save({
      content: 'User is allergic to peanuts',
      type: 'fact',
      metadata: {
        entities: ['user', 'peanuts'],
        topics: ['health'],
        confidence: 0.95,
        access_count: 0,
        last_accessed: new Date().toISOString(),
        decay_score: 1.0,
      },
    })

    const calls: Array<{ messages: any[] }> = []
    const mockLLMCall = async (messages: any[]) => {
      calls.push({ messages })
      return 'I remember you are allergic to peanuts.'
    }

    const wrapped = memory.wrap(mockLLMCall)
    const result = await wrapped([{ role: 'user', content: 'What do you know about me?' }])

    expect(result).toBe('I remember you are allergic to peanuts.')
    // The wrapped call should have injected a system message with memories
    expect(calls).toHaveLength(1)
    expect(calls[0].messages.length).toBeGreaterThan(1)
    expect(calls[0].messages[0].role).toBe('system')
    expect(calls[0].messages[0].content).toContain('peanuts')
  })
})
```

**Step 2: Run to verify failure**

Expected: FAIL — `memory.wrap is not a function`

**Step 3: Implement wrap()**

Add to `InkessMemory` class in `code/packages/sdk/src/client.ts`:
```typescript
/**
 * Wrap an LLM call function to automatically inject relevant memories
 * and extract new memories from the conversation.
 */
wrap(
  llmCall: (messages: Message[]) => Promise<string>,
): (messages: Message[]) => Promise<string> {
  return async (messages: Message[]): Promise<string> => {
    this.ensureInitialized()

    // 1. Build query from the last user message
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')
    const query = lastUserMessage?.content ?? ''

    // 2. Retrieve relevant memories
    let relevantMemories: Memory[] = []
    if (query) {
      relevantMemories = await this.retrieve(query)
    }

    // 3. Inject memories as system message
    let augmentedMessages = [...messages]
    if (relevantMemories.length > 0) {
      const memoryContext = relevantMemories
        .map((m) => `- [${m.type}] ${m.content}`)
        .join('\n')

      augmentedMessages = [
        {
          role: 'system' as const,
          content: `Relevant memories about this user:\n${memoryContext}`,
        },
        ...messages,
      ]
    }

    // 4. Call the original LLM function
    const response = await llmCall(augmentedMessages)

    // 5. Extract new memories from the conversation (async, non-blocking)
    const fullConversation: Message[] = [
      ...messages,
      { role: 'assistant', content: response },
    ]
    this.process(fullConversation).catch((err) => {
      this.logger.warn('Background memory extraction failed', err)
    })

    return response
  }
}
```

**Step 4: Run tests**

Run: `cd code && pnpm vitest run packages/sdk/src/client.test.ts`
Expected: PASS

**Step 5: Commit**

```
feat: add memory.wrap() middleware for automatic memory injection
```

---

### Task 7: Update Progress Doc + Final Build + Full Test

**Files:**
- Modify: `docs/project-progress.md`
- Modify: `CLAUDE.md`

**Step 1: Full build and test**

Run: `cd code && pnpm build && pnpm test`
Expected: all pass, 0 failures

**Step 2: Update progress document**

Update `docs/project-progress.md`:
- Phase 6: mark all completed items
- Phase 7: mark import/export, middleware wrap as completed

**Step 3: Update CLAUDE.md**

Add new packages to project structure, add new dev commands.

**Step 4: Commit**

```
docs: update progress and CLAUDE.md for Phase 6 + 7 completion
```

---

## Summary

| Task | Package | What | Tests |
|------|---------|------|-------|
| 1 | `@inkess/plugin-decay` | Forgetting curve decay + scheduled task | 5 |
| 2 | `@inkess/plugin-consolidation` | Short-term → long-term promotion via LLM | 5 |
| 3 | MCP Server | `memory_decay` + `memory_consolidate` tools | build check |
| 4 | MCP Server | `memory_graph` tool for relationship exploration | build check |
| 5 | SDK + MCP | `export()` / `import()` + `memory_export` tool | integration |
| 6 | SDK | `wrap()` middleware for automatic memory injection | unit |
| 7 | Docs | Progress + CLAUDE.md update | — |
