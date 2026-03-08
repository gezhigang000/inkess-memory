#!/usr/bin/env node

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createServer } from './server.js'

async function main(): Promise<void> {
  const { server, memory } = await createServer()

  const transport = new StdioServerTransport()
  await server.connect(transport)

  const cleanup = async () => {
    try {
      await memory.close()
    } catch {
      // Ignore errors during shutdown
    }
    process.exit(0)
  }

  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)
}

main().catch((error) => {
  console.error('Fatal: Failed to start Inkess Memory MCP server:', error)
  process.exit(1)
})
