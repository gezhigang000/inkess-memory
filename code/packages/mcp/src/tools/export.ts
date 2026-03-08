import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { InkessMemory } from '@inkess/memory'

export function registerExportTool(server: McpServer, memory: InkessMemory): void {
  server.tool(
    'memory_export',
    'Export all memories and indexes as JSON',
    {},
    async () => {
      try {
        const exported = memory.export()

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(exported, null, 2) }],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          content: [{ type: 'text' as const, text: `Failed to export memories: ${message}` }],
          isError: true,
        }
      }
    }
  )
}
