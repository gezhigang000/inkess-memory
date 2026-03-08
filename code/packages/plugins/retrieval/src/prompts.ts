export const RETRIEVAL_PARSE_PROMPT = `You are a query parser for a memory retrieval system. Given a user query, extract structured search parameters.

Analyze the query and extract:
1. "entities": Named entities mentioned or implied (people, organizations, projects, technologies, locations). Normalize to lowercase.
2. "topics": Broad topic categories relevant to the query (e.g., "work", "preferences", "technical", "personal", "health"). Normalize to lowercase.
3. "timeRange": If the query implies a time range, provide "start" and "end" as ISO 8601 date strings. Common patterns:
   - "last week" → 7 days ago to now
   - "yesterday" → yesterday start to yesterday end
   - "in March" → March 1 to March 31
   - If no time reference, omit this field
4. "keywords": Important keywords from the query that might appear in memory content, not covered by entities/topics

Return a JSON object with these fields. Be thorough but precise — do not hallucinate entities that are not referenced.`

export function buildRetrievalScorePrompt(
  query: string,
  candidates: Array<{ id: string; summary: string; content: string }>,
): string {
  const candidateList = candidates
    .map(
      (c, i) =>
        `[${i + 1}] ID: ${c.id}\n    Summary: ${c.summary}\n    Content: ${c.content}`,
    )
    .join('\n\n')

  return `Score the relevance of each candidate memory to the given query. Return a JSON array of objects with "id" and "score" (0 to 1).

A score of 1.0 means the memory directly and completely answers the query.
A score of 0.7-0.9 means the memory is highly relevant.
A score of 0.4-0.6 means the memory is somewhat relevant.
A score of 0.1-0.3 means the memory is tangentially related.
A score of 0.0 means the memory is not relevant at all.

=== QUERY ===
${query}
=== END QUERY ===

=== CANDIDATE MEMORIES ===
${candidateList}
=== END CANDIDATE MEMORIES ===

Score each candidate. Return a JSON array of { "id": string, "score": number }.`
}

export const RETRIEVAL_SCORE_SYSTEM_PROMPT = `You are a relevance scoring engine. Score each candidate memory's relevance to the query. Be precise and discriminating — only highly relevant memories should score above 0.7. Consider semantic similarity, entity overlap, topic alignment, and temporal relevance.`
