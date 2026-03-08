import type {
  Memory,
  MemoryPlugin,
  PluginContext,
} from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'
import {
  CONSOLIDATION_SCHEMA,
  CONSOLIDATION_SYSTEM_PROMPT,
  buildConsolidationPrompt,
} from './prompts.js'

export interface ConsolidationConfig {
  /** Minimum age in hours before a short-term memory is eligible for consolidation. Default: 24 */
  minAgeHours?: number
  /** How often the scheduled consolidation runs, in hours. Default: 24 */
  consolidationIntervalHours?: number
  /** Maximum number of memories to process per consolidation batch. Default: 50 */
  batchSize?: number
}

interface ConsolidationDecision {
  promote: string[]
  merge: { keep: string; discard: string[] }[]
  discard: string[]
}

function getEligibleMemories(
  ctx: PluginContext,
  minAgeHours: number,
): Memory[] {
  const shortTermMemories = ctx.cache.getByLayer('short-term')
  const cutoff = Date.now() - minAgeHours * 60 * 60 * 1000

  return shortTermMemories.filter((m) => {
    if (m.status !== 'active') return false
    const createdAt = new Date(m.created_at).getTime()
    return createdAt <= cutoff
  })
}

async function runConsolidation(
  ctx: PluginContext,
  minAgeHours: number,
  batchSize: number,
): Promise<void> {
  const eligible = getEligibleMemories(ctx, minAgeHours)

  if (eligible.length === 0) {
    ctx.logger.debug('No short-term memories eligible for consolidation')
    return
  }

  // Batch
  const batch = eligible.slice(0, batchSize)
  const candidateIds = new Set(batch.map((m) => m.id))

  ctx.logger.info(
    `Consolidating ${batch.length} short-term memories (${eligible.length} eligible)`,
  )

  // Call LLM
  let decision: ConsolidationDecision
  try {
    const prompt = buildConsolidationPrompt(batch)
    decision = await ctx.llm.generateJSON<ConsolidationDecision>(
      prompt,
      CONSOLIDATION_SCHEMA,
      {
        systemPrompt: CONSOLIDATION_SYSTEM_PROMPT,
        temperature: 0.2,
      },
    )
  } catch (err) {
    ctx.logger.warn(
      `Consolidation LLM call failed, skipping: ${err instanceof Error ? err.message : String(err)}`,
    )
    return
  }

  const now = nowISO()

  // Promote
  for (const id of decision.promote) {
    if (!candidateIds.has(id)) continue
    const memory = ctx.cache.get(id)
    if (!memory) continue
    ctx.cache.set({
      ...memory,
      layer: 'long-term',
      updated_at: now,
    })
    ctx.logger.debug(`Promoted memory ${id} to long-term`)
  }

  // Merge
  for (const op of decision.merge) {
    // Promote the keeper
    if (candidateIds.has(op.keep)) {
      const keeper = ctx.cache.get(op.keep)
      if (keeper) {
        ctx.cache.set({
          ...keeper,
          layer: 'long-term',
          updated_at: now,
        })
        ctx.logger.debug(`Merge: promoted keeper ${op.keep} to long-term`)
      }
    }

    // Archive the discarded
    for (const discardId of op.discard) {
      if (!candidateIds.has(discardId)) continue
      const discarded = ctx.cache.get(discardId)
      if (!discarded) continue
      ctx.cache.set({
        ...discarded,
        layer: 'archive',
        status: 'deprecated',
        updated_at: now,
      })
      ctx.logger.debug(`Merge: archived memory ${discardId}`)
    }
  }

  // Discard
  for (const id of decision.discard) {
    if (!candidateIds.has(id)) continue
    const memory = ctx.cache.get(id)
    if (!memory) continue
    ctx.cache.set({
      ...memory,
      layer: 'archive',
      status: 'deprecated',
      updated_at: now,
    })
    ctx.logger.debug(`Discarded memory ${id}`)
  }

  ctx.logger.info('Consolidation complete')
}

export function consolidation(config?: ConsolidationConfig): MemoryPlugin {
  const minAgeHours = config?.minAgeHours ?? 24
  const consolidationIntervalHours = config?.consolidationIntervalHours ?? 24
  const batchSize = config?.batchSize ?? 50

  return {
    name: 'consolidation',
    version: '0.1.0',
    description: 'Memory consolidation — promote, merge, or discard short-term memories',

    scheduledTasks: [
      {
        name: 'consolidation',
        interval: consolidationIntervalHours * 60 * 60, // convert hours to seconds
        handler: async (ctx: PluginContext): Promise<void> => {
          await runConsolidation(ctx, minAgeHours, batchSize)
        },
      },
    ],

    methods: {
      consolidate: async (ctx: PluginContext): Promise<void> => {
        await runConsolidation(ctx, minAgeHours, batchSize)
      },
    },
  }
}
