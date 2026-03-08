export const CONFLICT_DETECTION_SYSTEM_PROMPT = `You are a memory conflict detection engine. Given a new memory and a list of existing memories that share overlapping entities or topics, determine the relationship between the new memory and each existing memory.

For each existing memory, classify the relationship as one of:
- "supplement": The new memory adds additional information that complements the existing memory. They are about the same topic/entity but provide different, non-contradictory details. Action: create a bidirectional link between them.
- "update": The new memory contains more recent or more accurate information that supersedes the existing memory. This typically happens when facts change over time (e.g., someone moved to a new city, changed jobs, updated a preference). Action: deprecate the old memory, new memory inherits its links.
- "contradiction": The new memory directly contradicts the existing memory, and it is unclear which is correct, or both could be valid in different contexts. Action: compare confidence scores and deprecate the less reliable one.
- "unrelated": Despite sharing entities/topics, the memories are about different things. No action needed.

For each comparison, return:
1. "existing_id": The ID of the existing memory
2. "relation": One of "supplement", "update", "contradiction", "unrelated"
3. "reasoning": Brief explanation of why this classification was chosen
4. "confidence": How confident you are in this classification (0-1)

Be conservative — only classify as "update" or "contradiction" when you are fairly certain. When in doubt, classify as "supplement" or "unrelated".`

export function buildConflictDetectionPrompt(
  newMemory: { content: string; summary: string; entities: string[]; topics: string[] },
  existingMemories: Array<{
    id: string
    content: string
    summary: string
    entities: string[]
    topics: string[]
    confidence: number
  }>,
): string {
  const existingList = existingMemories
    .map(
      (m, i) =>
        `[${i + 1}] ID: ${m.id}\n    Summary: ${m.summary}\n    Content: ${m.content}\n    Entities: ${m.entities.join(', ')}\n    Confidence: ${m.confidence}`,
    )
    .join('\n\n')

  return `Analyze the relationship between the NEW memory and each EXISTING memory.

=== NEW MEMORY ===
Summary: ${newMemory.summary}
Content: ${newMemory.content}
Entities: ${newMemory.entities.join(', ')}
Topics: ${newMemory.topics.join(', ')}
=== END NEW MEMORY ===

=== EXISTING MEMORIES ===
${existingList}
=== END EXISTING MEMORIES ===

For each existing memory, determine the relationship. Return a JSON array.`
}

export const CONFLICT_DETECTION_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      existing_id: { type: 'string', description: 'ID of the existing memory' },
      relation: {
        type: 'string',
        enum: ['supplement', 'update', 'contradiction', 'unrelated'],
      },
      reasoning: { type: 'string', description: 'Brief explanation' },
      confidence: {
        type: 'number',
        minimum: 0,
        maximum: 1,
        description: 'Classification confidence',
      },
    },
    required: ['existing_id', 'relation', 'reasoning', 'confidence'],
  },
}
