import type { Memory } from '@inkess/memory-core'

export const CONSOLIDATION_SYSTEM_PROMPT = `You are a memory consolidation engine. Your job is to review short-term memories and decide which should be promoted to long-term storage, which should be merged together, and which should be discarded.

Guidelines for each decision:

**Promote** — Memory is valuable for future interactions and stands on its own:
- Contains a useful fact, preference, or relationship
- Is not redundant with other memories
- Has been validated (high confidence)

**Merge** — Two or more memories cover the same topic and can be combined:
- One memory should be the "keeper" (promoted to long-term)
- The others are discarded (moved to archive as deprecated)
- The keeper should already contain the essential information, or be the most complete version

**Discard** — Memory is no longer useful:
- Trivial or overly generic information
- Superseded by a newer, more accurate memory
- Extremely low confidence or speculative
- Ephemeral context that is no longer relevant

Return a JSON object with three arrays:
- "promote": array of memory IDs to promote to long-term
- "merge": array of merge operations, each with "keep" (ID to promote) and "discard" (array of IDs to archive)
- "discard": array of memory IDs to discard

Every input memory ID must appear in exactly one of these categories. Do not invent IDs that were not provided.`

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
          keep: { type: 'string', description: 'Memory ID to keep and promote' },
          discard: {
            type: 'array',
            items: { type: 'string' },
            description: 'Memory IDs to archive as deprecated',
          },
        },
        required: ['keep', 'discard'],
      },
      description: 'Merge operations',
    },
    discard: {
      type: 'array',
      items: { type: 'string' },
      description: 'Memory IDs to discard (archive as deprecated)',
    },
  },
  required: ['promote', 'merge', 'discard'],
}

export function buildConsolidationPrompt(memories: Memory[]): string {
  let prompt = `Review the following short-term memories and decide which to promote, merge, or discard.\n\n`
  prompt += `=== MEMORIES FOR REVIEW ===\n`

  for (const m of memories) {
    prompt += `\n[ID: ${m.id}]\n`
    prompt += `Type: ${m.type}\n`
    prompt += `Summary: ${m.summary}\n`
    prompt += `Content: ${m.content}\n`
    prompt += `Entities: ${m.metadata.entities.join(', ') || 'none'}\n`
    prompt += `Topics: ${m.metadata.topics.join(', ') || 'none'}\n`
    prompt += `Confidence: ${m.metadata.confidence}\n`
    prompt += `Created: ${m.created_at}\n`
  }

  prompt += `\n=== END MEMORIES ===\n\n`
  prompt += `Decide the fate of each memory. Return a JSON object with "promote", "merge", and "discard" arrays.`

  return prompt
}
