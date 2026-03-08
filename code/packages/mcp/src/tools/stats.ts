import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerStatsTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_stats',
    'Get statistics about stored memories',
    {},
    async () => {
      try {
        const stats = memory.stats()

        const lines = [
          'Memory Statistics',
          '=================',
          '',
          `Total memories: ${stats.total}`,
          '',
          'By type:',
          `  Facts:     ${stats.byType.fact ?? 0}`,
          `  Episodes:  ${stats.byType.episode ?? 0}`,
          `  Patterns:  ${stats.byType.pattern ?? 0}`,
          `  Relations: ${stats.byType.relation ?? 0}`,
          '',
          'By layer:',
          `  Working:    ${stats.byLayer.working ?? 0}`,
          `  Short-term: ${stats.byLayer['short-term'] ?? 0}`,
          `  Long-term:  ${stats.byLayer['long-term'] ?? 0}`,
          `  Archive:    ${stats.byLayer.archive ?? 0}`,
          '',
          `Entities tracked: ${stats.entities}`,
          `Topics tracked:   ${stats.topics}`,
          `Pending sync:     ${stats.pendingSync ? 'Yes' : 'No'}`,
        ]

        return {
          content: [{ type: 'text' as const, text: lines.join('\n') }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Failed to get memory stats: ${message}` }],
          isError: true,
        }
      }
    }
  )
}
