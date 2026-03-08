import type {
  Memory,
  MemoryPlugin,
  PluginContext,
} from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'
import {
  CONFLICT_DETECTION_SCHEMA,
  CONFLICT_DETECTION_SYSTEM_PROMPT,
  buildConflictDetectionPrompt,
} from './prompts.js'

interface ConflictResult {
  existing_id: string
  relation: 'supplement' | 'update' | 'contradiction' | 'unrelated'
  reasoning: string
  confidence: number
}

/**
 * Find existing memories that share entities or topics with the given memory.
 */
function findOverlappingMemories(
  memory: Memory,
  ctx: PluginContext,
): Memory[] {
  const seen = new Set<string>()
  const overlapping: Memory[] = []

  // Search by entities
  for (const entity of memory.metadata.entities) {
    const matches = ctx.cache.getByEntity(entity)
    for (const match of matches) {
      if (match.id !== memory.id && match.status === 'active' && !seen.has(match.id)) {
        seen.add(match.id)
        overlapping.push(match)
      }
    }
  }

  // Search by topics
  for (const topic of memory.metadata.topics) {
    const matches = ctx.cache.getByTopic(topic)
    for (const match of matches) {
      if (match.id !== memory.id && match.status === 'active' && !seen.has(match.id)) {
        seen.add(match.id)
        overlapping.push(match)
      }
    }
  }

  return overlapping
}

/**
 * Add a bidirectional link between two memories.
 */
function addLink(memory: Memory, linkedId: string): Memory {
  if (memory.links.includes(linkedId)) return memory
  return {
    ...memory,
    links: [...memory.links, linkedId],
    updated_at: nowISO(),
  }
}

/**
 * Deprecate an existing memory and transfer its links to the new memory.
 */
function deprecateMemory(
  existing: Memory,
  newMemory: Memory,
  ctx: PluginContext,
): Memory {
  // Mark existing as deprecated
  const deprecated: Memory = {
    ...existing,
    status: 'deprecated',
    updated_at: nowISO(),
  }
  ctx.cache.set(deprecated)

  // Transfer links from deprecated memory to new memory
  let updated = newMemory
  for (const linkId of existing.links) {
    if (linkId !== newMemory.id) {
      updated = addLink(updated, linkId)

      // Update the linked memory to point to the new memory instead
      const linked = ctx.cache.get(linkId)
      if (linked) {
        const updatedLinked: Memory = {
          ...linked,
          links: linked.links
            .filter((l) => l !== existing.id)
            .concat(newMemory.id),
          updated_at: nowISO(),
        }
        ctx.cache.set(updatedLinked)
      }
    }
  }

  return updated
}

export function conflict(): MemoryPlugin {
  return {
    name: 'conflict',
    version: '0.1.0',
    description: 'Memory conflict detection and resolution',

    onAfterExtract: async (
      memories: Memory[],
      ctx: PluginContext,
    ): Promise<Memory[]> => {
      if (memories.length === 0) return memories

      const processedMemories: Memory[] = []

      for (let memory of memories) {
        const overlapping = findOverlappingMemories(memory, ctx)

        if (overlapping.length === 0) {
          processedMemories.push(memory)
          continue
        }

        ctx.logger.debug(
          `Found ${overlapping.length} overlapping memories for: ${memory.summary}`,
        )

        // Limit to top 10 overlapping memories to keep prompt manageable
        const topOverlapping = overlapping.slice(0, 10)

        // Call LLM for conflict detection
        let results: ConflictResult[]
        try {
          const prompt = buildConflictDetectionPrompt(
            {
              content: memory.content,
              summary: memory.summary,
              entities: memory.metadata.entities,
              topics: memory.metadata.topics,
            },
            topOverlapping.map((m) => ({
              id: m.id,
              content: m.content,
              summary: m.summary,
              entities: m.metadata.entities,
              topics: m.metadata.topics,
              confidence: m.metadata.confidence,
            })),
          )

          results = await ctx.llm.generateJSON<ConflictResult[]>(
            prompt,
            CONFLICT_DETECTION_SCHEMA,
            {
              systemPrompt: CONFLICT_DETECTION_SYSTEM_PROMPT,
              temperature: 0.2,
            },
          )
        } catch (err) {
          ctx.logger.warn(
            `Conflict detection LLM call failed, keeping memory as-is: ${err instanceof Error ? err.message : String(err)}`,
          )
          processedMemories.push(memory)
          continue
        }

        if (!Array.isArray(results)) {
          ctx.logger.warn('Conflict detection returned non-array, keeping memory as-is')
          processedMemories.push(memory)
          continue
        }

        // Process each conflict result
        for (const result of results) {
          if (result.confidence < 0.6) {
            ctx.logger.debug(
              `Low confidence conflict detection (${result.confidence}) for ${result.existing_id}, skipping`,
            )
            continue
          }

          const existing = ctx.cache.get(result.existing_id)
          if (!existing || existing.status !== 'active') continue

          switch (result.relation) {
            case 'supplement': {
              // Create bidirectional links
              ctx.logger.debug(
                `Supplement: linking ${memory.id} <-> ${existing.id}`,
              )
              memory = addLink(memory, existing.id)

              const updatedExisting = addLink(existing, memory.id)
              ctx.cache.set(updatedExisting)
              break
            }

            case 'update': {
              // Deprecate old, inherit links
              ctx.logger.info(
                `Update: deprecating ${existing.id} in favor of ${memory.id} — ${result.reasoning}`,
              )
              memory = deprecateMemory(existing, memory, ctx)
              break
            }

            case 'contradiction': {
              // Compare confidence, deprecate lower
              if (memory.metadata.confidence >= existing.metadata.confidence) {
                ctx.logger.info(
                  `Contradiction: deprecating ${existing.id} (confidence ${existing.metadata.confidence}) in favor of new memory (confidence ${memory.metadata.confidence})`,
                )
                memory = deprecateMemory(existing, memory, ctx)
              } else {
                ctx.logger.info(
                  `Contradiction: new memory has lower confidence (${memory.metadata.confidence} vs ${existing.metadata.confidence}), deprecating new memory`,
                )
                memory = {
                  ...memory,
                  status: 'deprecated',
                  updated_at: nowISO(),
                }
              }
              break
            }

            case 'unrelated':
              // No action needed
              break
          }
        }

        processedMemories.push(memory)
      }

      return processedMemories
    },
  }
}
