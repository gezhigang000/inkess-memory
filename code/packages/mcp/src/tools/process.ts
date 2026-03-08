import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'
import type { Memory } from '@inkess/memory-core'
import { z } from 'zod'

export function registerProcessTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_process',
    'Process a conversation to automatically extract and store memories',
    {
      messages: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']).describe('The role of the message sender'),
            content: z.string().describe('The message content'),
          })
        )
        .min(1)
        .describe('The conversation messages to process'),
    },
    async ({ messages }) => {
      try {
        const result = await memory.process(messages)

        if (!result || result.length === 0) {
          return {
            content: [
              {
                type: 'text' as const,
                text: 'Conversation processed. No new memories were extracted.',
              },
            ],
          }
        }

        const summary = result.map((m: Memory, i: number) => {
          const lines = [
            `[${i + 1}] ${m.type.toUpperCase()}: ${m.content}`,
            `    Confidence: ${(m.metadata.confidence * 100).toFixed(0)}%`,
          ]
          if (m.metadata.topics.length > 0) {
            lines.push(`    Topics: ${m.metadata.topics.join(', ')}`)
          }
          return lines.join('\n')
        })

        const text = `Processed conversation and extracted ${result.length} memor${result.length === 1 ? 'y' : 'ies'}:\n\n${summary.join('\n\n')}`

        return {
          content: [{ type: 'text' as const, text }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [
            { type: 'text' as const, text: `Failed to process conversation: ${message}` },
          ],
          isError: true,
        }
      }
    }
  )
}
