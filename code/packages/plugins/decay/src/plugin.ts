import type {
  Memory,
  MemoryPlugin,
  PluginContext,
} from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'

export interface DecayConfig {
  /** Decay rate for the exponential forgetting curve. Default: 0.05 */
  decayLambda?: number
  /** Memories with decay_score below this are archived. Default: 0.1 */
  archiveThreshold?: number
  /** Interval in hours between scheduled decay runs. Default: 12 */
  decayIntervalHours?: number
}

/**
 * Calculate the number of days between two ISO date strings.
 */
function daysBetween(from: string, to: string): number {
  const diff = new Date(to).getTime() - new Date(from).getTime()
  return Math.max(0, diff / (1000 * 60 * 60 * 24))
}

/**
 * Compute decay score using the forgetting curve formula:
 *   decay_score = confidence * recency_factor * access_factor
 *   recency_factor = e^(-lambda * days_since_last_access)
 *   access_factor = max(0.1, log(1 + access_count) / log(1 + max_access_count))
 */
function computeDecayScore(
  memory: Memory,
  now: string,
  lambda: number,
  maxAccessCount: number,
): number {
  const daysSinceAccess = daysBetween(memory.metadata.last_accessed, now)
  const recencyFactor = Math.exp(-lambda * daysSinceAccess)

  const accessFactor = maxAccessCount > 0
    ? Math.max(0.1, Math.log(1 + memory.metadata.access_count) / Math.log(1 + maxAccessCount))
    : 0.1

  return memory.metadata.confidence * recencyFactor * accessFactor
}

/**
 * Run decay on all eligible memories in the cache.
 */
async function runDecay(ctx: PluginContext, lambda: number, archiveThreshold: number): Promise<void> {
  const allMemories = ctx.cache.getAll()

  // Filter to only active memories in short-term or long-term layers
  const eligible = allMemories.filter(
    (m) => m.status === 'active' && (m.layer === 'short-term' || m.layer === 'long-term'),
  )

  if (eligible.length === 0) {
    ctx.logger.debug('No eligible memories for decay')
    return
  }

  // Find max access count across eligible memories
  const maxAccessCount = Math.max(...eligible.map((m) => m.metadata.access_count))

  const now = nowISO()
  let archivedCount = 0
  let updatedCount = 0

  for (const memory of eligible) {
    const newScore = computeDecayScore(memory, now, lambda, maxAccessCount)

    if (newScore < archiveThreshold) {
      // Archive the memory
      ctx.cache.set({
        ...memory,
        layer: 'archive',
        status: 'archived',
        metadata: { ...memory.metadata, decay_score: newScore },
        updated_at: now,
      })
      archivedCount++
    } else if (Math.abs(newScore - memory.metadata.decay_score) > 0.001) {
      // Update decay score if changed significantly
      ctx.cache.set({
        ...memory,
        metadata: { ...memory.metadata, decay_score: newScore },
        updated_at: now,
      })
      updatedCount++
    }
  }

  ctx.logger.info(
    `Decay complete: ${archivedCount} archived, ${updatedCount} updated out of ${eligible.length} eligible`,
  )
}

export function decay(config?: DecayConfig): MemoryPlugin {
  const lambda = config?.decayLambda ?? 0.05
  const archiveThreshold = config?.archiveThreshold ?? 0.1
  const intervalHours = config?.decayIntervalHours ?? 12

  return {
    name: 'decay',
    version: '0.1.0',
    description: 'Memory decay based on forgetting curve',

    methods: {
      decay: async (ctx: PluginContext): Promise<void> => {
        await runDecay(ctx, lambda, archiveThreshold)
      },
    },

    scheduledTasks: [
      {
        name: 'memory-decay',
        interval: intervalHours * 3600, // convert hours to seconds
        handler: async (ctx: PluginContext): Promise<void> => {
          await runDecay(ctx, lambda, archiveThreshold)
        },
      },
    ],
  }
}
