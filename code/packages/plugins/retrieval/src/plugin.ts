import type {
  Memory,
  MemoryPlugin,
  PluginContext,
} from '@inkess/memory-core'
import { nowISO } from '@inkess/memory-core'
import { IndexStore } from './index-store.js'
import {
  RETRIEVAL_PARSE_PROMPT,
  RETRIEVAL_SCORE_SYSTEM_PROMPT,
  buildRetrievalScorePrompt,
} from './prompts.js'

export interface RetrievalConfig {
  /** Maximum number of results to return. Default: 10 */
  maxResults?: number
  /** Whether to use LLM scoring when candidates exceed threshold. Default: true */
  useLLMScoring?: boolean
  /** Minimum number of candidates before LLM scoring kicks in. Default: 20 */
  llmScoringThreshold?: number
}

interface ParsedQuery {
  entities: string[]
  topics: string[]
  keywords: string[]
  timeRange?: { start: string; end: string }
}

interface ScoredCandidate {
  id: string
  score: number
}

const QUERY_PARSE_SCHEMA = {
  type: 'object',
  properties: {
    entities: {
      type: 'array',
      items: { type: 'string' },
      description: 'Named entities from the query',
    },
    topics: {
      type: 'array',
      items: { type: 'string' },
      description: 'Topic categories',
    },
    keywords: {
      type: 'array',
      items: { type: 'string' },
      description: 'Important keywords',
    },
    timeRange: {
      type: 'object',
      properties: {
        start: { type: 'string', description: 'ISO 8601 start date' },
        end: { type: 'string', description: 'ISO 8601 end date' },
      },
      required: ['start', 'end'],
      description: 'Optional time range filter',
    },
  },
  required: ['entities', 'topics', 'keywords'],
}

const SCORE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      score: { type: 'number', minimum: 0, maximum: 1 },
    },
    required: ['id', 'score'],
  },
}

/**
 * Simple keyword-based query parsing for short queries.
 * Falls back to this when LLM parsing is unnecessary.
 */
function simpleParseQuery(query: string): ParsedQuery {
  const words = query
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2)

  // Filter out common stop words
  const stopWords = new Set([
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all',
    'can', 'had', 'her', 'was', 'one', 'our', 'out', 'has',
    'have', 'from', 'that', 'this', 'with', 'what', 'which',
    'when', 'where', 'how', 'who', 'why', 'about', 'does',
  ])

  const keywords = words.filter((w) => !stopWords.has(w))

  return {
    entities: keywords, // Treat all significant words as potential entities
    topics: keywords,
    keywords,
  }
}

function computeKeywordScore(memory: Memory, parsedQuery: ParsedQuery): number {
  const allTerms = [
    ...parsedQuery.entities,
    ...parsedQuery.topics,
    ...parsedQuery.keywords,
  ].map((t) => t.toLowerCase())

  if (allTerms.length === 0) return 0

  let matchCount = 0
  const contentLower = memory.content.toLowerCase()
  const summaryLower = memory.summary.toLowerCase()
  const memoryEntities = memory.metadata.entities.map((e) => e.toLowerCase())
  const memoryTopics = memory.metadata.topics.map((t) => t.toLowerCase())

  for (const term of allTerms) {
    if (memoryEntities.some((e) => e.includes(term) || term.includes(e))) {
      matchCount += 2 // Entity match is weighted higher
    } else if (memoryTopics.some((t) => t.includes(term) || term.includes(t))) {
      matchCount += 1.5
    } else if (contentLower.includes(term) || summaryLower.includes(term)) {
      matchCount += 1
    }
  }

  // Normalize by the number of search terms, cap at 1.0
  return Math.min(matchCount / (allTerms.length * 2), 1.0)
}

export function retrieval(config?: RetrievalConfig): MemoryPlugin {
  const maxResults = config?.maxResults ?? 10
  const useLLMScoring = config?.useLLMScoring ?? true
  const llmScoringThreshold = config?.llmScoringThreshold ?? 20

  const indexStore = new IndexStore()

  return {
    name: 'retrieval',
    version: '0.1.0',
    description: 'Memory retrieval using local indexes and optional LLM scoring',

    onAfterRetrieve: async (
      memories: Memory[],
      _query: string,
      ctx: PluginContext,
    ): Promise<Memory[]> => {
      // Apply maxResults limit
      if (memories.length > maxResults) {
        ctx.logger.debug(
          `Capping retrieval results from ${memories.length} to ${maxResults}`,
        )
        return memories.slice(0, maxResults)
      }
      return memories
    },

    methods: {
      retrieve: async (
        ctx: PluginContext,
        query: string,
        options?: { maxResults?: number; sessionId?: string },
      ): Promise<Memory[]> => {
        if (!query || query.trim().length === 0) {
          ctx.logger.debug('Empty query, returning no results')
          return []
        }

        const effectiveMaxResults = options?.maxResults ?? maxResults

        ctx.logger.debug(`Retrieving memories for query: "${query}"`)

        // Step 1: Parse query
        let parsedQuery: ParsedQuery

        // Use simple parsing for short queries (< 5 words), LLM for complex ones
        const wordCount = query.trim().split(/\s+/).length
        if (wordCount <= 5) {
          ctx.logger.debug('Using simple keyword parsing for short query')
          parsedQuery = simpleParseQuery(query)
        } else {
          try {
            parsedQuery = await ctx.llm.generateJSON<ParsedQuery>(
              `Parse this query: "${query}"`,
              QUERY_PARSE_SCHEMA,
              {
                systemPrompt: RETRIEVAL_PARSE_PROMPT,
                temperature: 0.1,
              },
            )
          } catch (err) {
            ctx.logger.warn(
              `LLM query parsing failed, falling back to simple parsing: ${err instanceof Error ? err.message : String(err)}`,
            )
            parsedQuery = simpleParseQuery(query)
          }
        }

        ctx.logger.debug(
          `Parsed query — entities: [${parsedQuery.entities.join(', ')}], topics: [${parsedQuery.topics.join(', ')}]`,
        )

        // Step 2: Query local indexes
        const entityIds = indexStore.findByEntities(parsedQuery.entities, ctx.cache)
        const topicIds = indexStore.findByTopics(parsedQuery.topics, ctx.cache)

        let timeRangeIds: string[] = []
        if (parsedQuery.timeRange) {
          timeRangeIds = indexStore.findByTimeRange(
            parsedQuery.timeRange.start,
            parsedQuery.timeRange.end,
            ctx.cache,
          )
        }

        // Merge primary results
        let candidateIds = indexStore.mergeAndDedup(
          entityIds,
          topicIds,
          timeRangeIds,
        )

        // Expand with linked memories
        if (candidateIds.length > 0 && candidateIds.length < effectiveMaxResults * 3) {
          const linkedIds = indexStore.findLinked(candidateIds, ctx.cache)
          candidateIds = indexStore.mergeAndDedup(candidateIds, linkedIds)
        }

        ctx.logger.debug(`Found ${candidateIds.length} candidate memory IDs from indexes`)

        // If no index results, fall back to scanning all active memories
        if (candidateIds.length === 0) {
          ctx.logger.debug('No index results, scanning all active memories')
          const allMemories = ctx.cache
            .getAll()
            .filter((m) => m.status === 'active')

          // Score by keyword match
          const scored = allMemories
            .map((m) => ({ memory: m, score: computeKeywordScore(m, parsedQuery) }))
            .filter((s) => s.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, effectiveMaxResults)

          const results = scored.map((s) => s.memory)
          updateAccessMetadata(results, ctx)
          return results
        }

        // Step 3: Read candidate memories from cache
        const candidates: Memory[] = []
        for (const id of candidateIds) {
          const memory = ctx.cache.get(id)
          if (memory && memory.status === 'active') {
            candidates.push(memory)
          }
        }

        if (candidates.length === 0) {
          ctx.logger.debug('No active candidates found')
          return []
        }

        ctx.logger.debug(`${candidates.length} active candidates loaded`)

        // Step 4: Score candidates
        let scoredMemories: Array<{ memory: Memory; score: number }>

        if (
          useLLMScoring &&
          candidates.length >= llmScoringThreshold
        ) {
          ctx.logger.debug(
            `Using LLM scoring for ${candidates.length} candidates (threshold: ${llmScoringThreshold})`,
          )

          const candidateSummaries = candidates.map((c) => ({
            id: c.id,
            summary: c.summary,
            content: c.content.slice(0, 300),
          }))

          try {
            const scorePrompt = buildRetrievalScorePrompt(query, candidateSummaries)
            const scores = await ctx.llm.generateJSON<ScoredCandidate[]>(
              scorePrompt,
              SCORE_SCHEMA,
              {
                systemPrompt: RETRIEVAL_SCORE_SYSTEM_PROMPT,
                temperature: 0.1,
              },
            )

            const scoreMap = new Map(scores.map((s) => [s.id, s.score]))
            scoredMemories = candidates.map((m) => ({
              memory: m,
              score: scoreMap.get(m.id) ?? computeKeywordScore(m, parsedQuery),
            }))
          } catch (err) {
            ctx.logger.warn(
              `LLM scoring failed, falling back to keyword scoring: ${err instanceof Error ? err.message : String(err)}`,
            )
            scoredMemories = candidates.map((m) => ({
              memory: m,
              score: computeKeywordScore(m, parsedQuery),
            }))
          }
        } else {
          // Use keyword scoring for small candidate sets
          scoredMemories = candidates.map((m) => ({
            memory: m,
            score: computeKeywordScore(m, parsedQuery),
          }))
        }

        // Step 5: Sort and return top-K
        scoredMemories.sort((a, b) => b.score - a.score)
        const topResults = scoredMemories
          .slice(0, effectiveMaxResults)
          .map((s) => s.memory)

        // Step 6: Update access metadata
        updateAccessMetadata(topResults, ctx)

        ctx.logger.info(
          `Retrieved ${topResults.length} memories for query: "${query}"`,
        )
        return topResults
      },
    },
  }
}

function updateAccessMetadata(memories: Memory[], ctx: PluginContext): void {
  const now = nowISO()
  for (const memory of memories) {
    const updated: Memory = {
      ...memory,
      metadata: {
        ...memory.metadata,
        access_count: memory.metadata.access_count + 1,
        last_accessed: now,
      },
      updated_at: now,
    }
    ctx.cache.set(updated)
  }
}
