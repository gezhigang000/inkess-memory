import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'
import { z } from 'zod'

export function registerGraphTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_graph',
    'Traverse the memory graph starting from a given memory, following links up to a specified depth',
    {
      memory_id: z.string().describe('The ID of the root memory to start traversal from'),
      depth: z
        .number()
        .int()
        .min(1)
        .max(3)
        .optional()
        .default(1)
        .describe('How many levels of links to follow (1-3, default 1)'),
    },
    async ({ memory_id, depth }) => {
      try {
        const root = memory.get(memory_id)
        if (!root) {
          return {
            content: [{ type: 'text' as const, text: `Memory not found: ${memory_id}` }],
            isError: true,
          }
        }

        const visited = new Set<string>([memory_id])
        // Each entry in the queue: [id, depth-level]
        const queue: Array<[string, number]> = []
        // Group memories by depth level
        const levels: Map<number, Array<{ id: string; type: string; summary: string; confidence: number }>> = new Map()

        // Seed BFS with root's links at depth 1
        for (const linkedId of root.links) {
          if (!visited.has(linkedId)) {
            visited.add(linkedId)
            queue.push([linkedId, 1])
          }
        }

        // BFS
        while (queue.length > 0) {
          const [currentId, currentDepth] = queue.shift()!
          const mem = memory.get(currentId)
          if (!mem) continue

          if (!levels.has(currentDepth)) {
            levels.set(currentDepth, [])
          }
          levels.get(currentDepth)!.push({
            id: mem.id,
            type: mem.type,
            summary: mem.summary,
            confidence: mem.metadata.confidence,
          })

          // Continue BFS if we haven't reached max depth
          if (currentDepth < depth) {
            for (const linkedId of mem.links) {
              if (!visited.has(linkedId)) {
                visited.add(linkedId)
                queue.push([linkedId, currentDepth + 1])
              }
            }
          }
        }

        // Format output
        const lines: string[] = [
          `Root: [${root.type}] ${root.summary} (${root.id})`,
        ]

        if (levels.size === 0) {
          lines.push('')
          lines.push('This memory has no linked memories.')
        } else {
          for (let d = 1; d <= depth; d++) {
            const entries = levels.get(d)
            if (!entries || entries.length === 0) continue
            lines.push('')
            lines.push(`--- Depth ${d} (${entries.length} ${entries.length === 1 ? 'memory' : 'memories'}) ---`)
            for (const entry of entries) {
              lines.push(`  [${entry.type}] ${entry.summary}`)
              lines.push(`    ID: ${entry.id} | Confidence: ${Math.round(entry.confidence * 100)}%`)
            }
          }
        }

        return {
          content: [{ type: 'text' as const, text: lines.join('\n') }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Failed to traverse memory graph: ${message}` }],
          isError: true,
        }
      }
    }
  )
}
