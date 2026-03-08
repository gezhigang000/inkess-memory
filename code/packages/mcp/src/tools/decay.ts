import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerDecayTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_decay',
    'Run memory decay to recalculate importance scores and archive forgotten memories',
    {},
    async () => {
      try {
        await memory.decay()
        const stats = memory.stats()
        return {
          content: [{
            type: 'text' as const,
            text: `Decay complete. ${stats.total} memories remaining (${stats.byLayer['archive'] ?? 0} archived).`,
          }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Decay failed: ${message}` }],
          isError: true,
        }
      }
    },
  )
}
