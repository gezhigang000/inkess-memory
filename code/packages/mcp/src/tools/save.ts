import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'
import type { MemoryType } from '@inkess/memory-core'
import { z } from 'zod'

export function registerSaveTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_save',
    'Manually save a piece of information as a memory',
    {
      content: z.string().describe('The content to save as a memory'),
      type: z
        .enum(['fact', 'episode', 'pattern', 'relation'])
        .optional()
        .describe('The type of memory (default: fact)'),
      topics: z
        .array(z.string())
        .optional()
        .describe('Topics/tags to associate with this memory'),
    },
    async ({ content, type, topics }) => {
      try {
        const result = await memory.save({
          content,
          type: type as MemoryType | undefined,
          metadata: topics?.length
            ? { entities: [], topics, confidence: 1.0, access_count: 0, last_accessed: '', decay_score: 1.0 }
            : undefined,
        })

        if (!result) {
          return {
            content: [{ type: 'text' as const, text: 'Memory was filtered out by a plugin and not saved.' }],
          }
        }

        const lines = [
          'Memory saved successfully.',
          '',
          `  ID: ${result.id}`,
          `  Type: ${result.type}`,
          `  Content: ${result.content}`,
        ]
        if (result.metadata.topics.length > 0) {
          lines.push(`  Topics: ${result.metadata.topics.join(', ')}`)
        }
        lines.push(`  Layer: ${result.layer}`)

        return {
          content: [{ type: 'text' as const, text: lines.join('\n') }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Failed to save memory: ${message}` }],
          isError: true,
        }
      }
    }
  )
}
