import type {
  Memory,
  MemoryPlugin,
  MemoryType,
  Message,
  PluginContext,
} from '@inkess/memory-core'
import { generateMemoryId, nowISO } from '@inkess/memory-core'
import {
  EXTRACTION_SYSTEM_PROMPT,
  buildExtractionUserPrompt,
} from './prompts.js'

export interface ExtractionConfig {
  /** Maximum number of memories to extract per call. Default: 10 */
  maxExtractionsPerCall?: number
}

interface RawExtraction {
  content: string
  summary: string
  type: MemoryType
  entities: string[]
  topics: string[]
  confidence: number
}

const EXTRACTION_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      content: { type: 'string', description: 'Full memory content' },
      summary: {
        type: 'string',
        description: 'Concise summary under 20 words',
      },
      type: {
        type: 'string',
        enum: ['fact', 'episode', 'pattern', 'relation'],
      },
      entities: {
        type: 'array',
        items: { type: 'string' },
        description: 'Relevant entities',
      },
      topics: {
        type: 'array',
        items: { type: 'string' },
        description: 'Relevant topics',
      },
      confidence: {
        type: 'number',
        minimum: 0,
        maximum: 1,
        description: 'Confidence score',
      },
    },
    required: ['content', 'summary', 'type', 'entities', 'topics', 'confidence'],
  },
}

function isValidMemoryType(type: string): type is MemoryType {
  return ['fact', 'episode', 'pattern', 'relation'].includes(type)
}

function validateExtraction(raw: RawExtraction): boolean {
  if (!raw.content || typeof raw.content !== 'string') return false
  if (!raw.summary || typeof raw.summary !== 'string') return false
  if (!isValidMemoryType(raw.type)) return false
  if (!Array.isArray(raw.entities)) return false
  if (!Array.isArray(raw.topics)) return false
  if (typeof raw.confidence !== 'number' || raw.confidence < 0 || raw.confidence > 1)
    return false
  return true
}

function rawToMemory(raw: RawExtraction, sessionId: string): Memory {
  const now = nowISO()
  return {
    id: generateMemoryId(),
    type: raw.type,
    layer: 'working',
    content: raw.content,
    summary: raw.summary,
    source: {
      session_id: sessionId,
      timestamp: now,
      context_snippet: raw.content.slice(0, 200),
    },
    metadata: {
      entities: raw.entities.map((e) => e.toLowerCase().trim()),
      topics: raw.topics.map((t) => t.toLowerCase().trim()),
      confidence: raw.confidence,
      access_count: 0,
      last_accessed: now,
      decay_score: 1.0,
    },
    links: [],
    created_at: now,
    updated_at: now,
    version: 1,
    status: 'active',
  }
}

export function extraction(config?: ExtractionConfig): MemoryPlugin {
  const maxExtractions = config?.maxExtractionsPerCall ?? 10

  return {
    name: 'extraction',
    version: '0.1.0',
    description: 'Automatic memory extraction from conversations using LLM',

    onAfterExtract: async (
      memories: Memory[],
      ctx: PluginContext,
    ): Promise<Memory[]> => {
      // Validate all memories and cap at max
      const validated = memories.filter((m) => {
        if (!m.content || !m.summary || !m.type) {
          ctx.logger.warn(`Dropping invalid memory: missing required fields`)
          return false
        }
        if (m.metadata.confidence < 0.6) {
          ctx.logger.debug(
            `Dropping low-confidence memory: ${m.summary} (${m.metadata.confidence})`,
          )
          return false
        }
        return true
      })

      if (validated.length > maxExtractions) {
        ctx.logger.info(
          `Capping extractions from ${validated.length} to ${maxExtractions}`,
        )
        // Keep the highest confidence ones
        validated.sort((a, b) => b.metadata.confidence - a.metadata.confidence)
        return validated.slice(0, maxExtractions)
      }

      return validated
    },

    methods: {
      extract: async (
        ctx: PluginContext,
        messages: Message[],
        sessionId?: string,
      ): Promise<Memory[]> => {
        if (!messages || messages.length === 0) {
          ctx.logger.debug('No messages to extract from')
          return []
        }

        const effectiveSessionId = sessionId ?? 'unknown'

        // Gather existing memory summaries for conflict hints
        const existingMemories = ctx.cache.getAll()
        const existingSummaries = existingMemories
          .filter((m) => m.status === 'active')
          .map((m) => m.summary)

        // Build prompt
        const userPrompt = buildExtractionUserPrompt(messages, existingSummaries)

        ctx.logger.debug(
          `Extracting memories from ${messages.length} messages with ${existingSummaries.length} existing memory hints`,
        )

        // Call LLM
        let rawExtractions: RawExtraction[]
        try {
          rawExtractions = await ctx.llm.generateJSON<RawExtraction[]>(
            userPrompt,
            EXTRACTION_SCHEMA,
            {
              systemPrompt: EXTRACTION_SYSTEM_PROMPT,
              temperature: 0.3,
            },
          )
        } catch (err) {
          ctx.logger.error(
            `LLM extraction failed: ${err instanceof Error ? err.message : String(err)}`,
          )
          return []
        }

        if (!Array.isArray(rawExtractions)) {
          ctx.logger.warn('LLM returned non-array response, returning empty')
          return []
        }

        // Validate and convert
        const memories: Memory[] = []
        for (const raw of rawExtractions) {
          if (!validateExtraction(raw)) {
            ctx.logger.warn(`Dropping invalid extraction: ${JSON.stringify(raw).slice(0, 100)}`)
            continue
          }
          memories.push(rawToMemory(raw, effectiveSessionId))
        }

        ctx.logger.info(`Extracted ${memories.length} memories from conversation`)
        return memories
      },
    },
  }
}
