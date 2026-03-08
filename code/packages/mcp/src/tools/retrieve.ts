import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'
import type { Memory } from '@inkess/memory-core'
import { z } from 'zod'

export function registerRetrieveTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_retrieve',
    'Search and retrieve relevant memories based on a query',
    {
      query: z.string().describe('The search query to find relevant memories'),
      limit: z.number().int().min(1).max(100).optional().describe('Maximum number of memories to return (default: 10)'),
    },
    async ({ query, limit }) => {
      try {
        const memories = await memory.retrieve(query, { maxResults: limit })

        if (!memories || memories.length === 0) {
          return {
            content: [{ type: 'text' as const, text: 'No memories found matching the query.' }],
          }
        }

        const formatted = memories.map((m: Memory, i: number) => {
          const lines = [
            `[${i + 1}] ${m.type.toUpperCase()}`,
            `    Content: ${m.content}`,
            `    Confidence: ${(m.metadata.confidence * 100).toFixed(0)}%`,
          ]
          if (m.metadata.topics.length > 0) {
            lines.push(`    Topics: ${m.metadata.topics.join(', ')}`)
          }
          if (m.metadata.entities.length > 0) {
            lines.push(`    Entities: ${m.metadata.entities.join(', ')}`)
          }
          lines.push(`    Layer: ${m.layer} | Status: ${m.status}`)
          lines.push(`    ID: ${m.id}`)
          return lines.join('\n')
        })

        const text = `Found ${memories.length} memor${memories.length === 1 ? 'y' : 'ies'}:\n\n${formatted.join('\n\n')}`

        return {
          content: [{ type: 'text' as const, text }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Failed to retrieve memories: ${message}` }],
          isError: true,
        }
      }
    }
  )
}
