import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerConsolidateTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_consolidate',
    'Run memory consolidation to merge related memories and promote important ones to long-term storage',
    {},
    async () => {
      try {
        await memory.consolidate()
        const stats = memory.stats()
        return {
          content: [{
            type: 'text' as const,
            text: `Consolidation complete. ${stats.total} memories total (${stats.byLayer['long-term'] ?? 0} long-term, ${stats.byLayer['short-term'] ?? 0} short-term).`,
          }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Consolidation failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
