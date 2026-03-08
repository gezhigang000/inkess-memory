import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { LocalStorageProvider } from './storage/local.js'

const PORT = parseInt(process.env.PORT ?? '3456', 10)
const DATA_DIR = process.env.DATA_DIR ?? './data'

const storage = new LocalStorageProvider(DATA_DIR)
const app = createApp({ storage })

console.log(`[inkess-memory-server] Starting dev server...`)
console.log(`[inkess-memory-server] Data directory: ${DATA_DIR}`)
console.log(`[inkess-memory-server] Listening on http://localhost:${PORT}`)

serve({
  fetch: app.fetch,
  port: PORT,
})
