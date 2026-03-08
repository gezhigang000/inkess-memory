import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { InkessMemory } from '@inkess/memory'
import type { InkessMemoryConfig, LLMProviderType } from '@inkess/memory-core'
import { registerRetrieveTool, registerSaveTool, registerProcessTool, registerStatsTool, registerDecayTool, registerConsolidateTool, registerGraphTool, registerExportTool } from './tools/index.js'

export interface McpServerOptions {
  /** Override config instead of reading from environment */
  config?: InkessMemoryConfig
}

function readConfigFromEnv(): InkessMemoryConfig {
  const apiKey = process.env.INKESS_MEMORY_KEY
  if (!apiKey) {
    throw new Error(
      'INKESS_MEMORY_KEY environment variable is required. ' +
        'Set it to your Inkess Memory API key.'
    )
  }

  const llmProvider = (process.env.LLM_PROVIDER ?? 'anthropic') as LLMProviderType
  let llmApiKey: string | undefined

  if (llmProvider === 'anthropic') {
    llmApiKey = process.env.ANTHROPIC_API_KEY
  } else if (llmProvider === 'openai') {
    llmApiKey = process.env.OPENAI_API_KEY
  }

  if (!llmApiKey) {
    const envVar = llmProvider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    throw new Error(
      `${envVar} environment variable is required for LLM provider '${llmProvider}'.`
    )
  }

  const config: InkessMemoryConfig = {
    server: {
      apiKey,
      endpoint: process.env.INKESS_SERVER_ENDPOINT ?? 'https://api.inkess.com',
    },
    llm: {
      provider: llmProvider,
      apiKey: llmApiKey,
      model: process.env.LLM_MODEL,
    },
    plugins: [],
  }

  return config
}

async function loadPlugins(config: InkessMemoryConfig): Promise<InkessMemoryConfig> {
  const plugins = [...(config.plugins ?? [])]

  try {
    const { extraction } = await import('@inkess/plugin-extraction')
    plugins.push(extraction())
  } catch {
    // Plugin not available; skip
  }

  try {
    const { retrieval } = await import('@inkess/plugin-retrieval')
    plugins.push(retrieval())
  } catch {
    // Plugin not available; skip
  }

  try {
    const { conflict } = await import('@inkess/plugin-conflict')
    plugins.push(conflict())
  } catch {
    // Plugin not available; skip
  }

  try {
    const { decay } = await import('@inkess/plugin-decay')
    plugins.push(decay())
  } catch {
    // Plugin not available; skip
  }

  try {
    const { consolidation } = await import('@inkess/plugin-consolidation')
    plugins.push(consolidation())
  } catch {
    // Plugin not available; skip
  }

  return { ...config, plugins }
}

export async function createServer(options?: McpServerOptions): Promise<{
  server: McpServer
  memory: InkessMemory
}> {
  const rawConfig = options?.config ?? readConfigFromEnv()
  const config = await loadPlugins(rawConfig)

  const memory = new InkessMemory(config)

  const server = new McpServer({
    name: 'inkess-memory',
    version: '0.1.0',
  })

  // Register all tools
  registerRetrieveTool(server, memory)
  registerSaveTool(server, memory)
  registerProcessTool(server, memory)
  registerStatsTool(server, memory)
  registerDecayTool(server, memory)
  registerConsolidateTool(server, memory)
  registerGraphTool(server, memory)
  registerExportTool(server, memory)

  // Initialize memory (pull from server, etc.)
  await memory.init()

  return { server, memory }
}
