# Inkess Memory

Plugin-based memory SDK for LLM applications. Remote storage + local runtime architecture.

## Project Structure

```
inkess-memory/
├── docs/              # Product design, tech architecture, visual standard
├── code/              # Application source code
│   ├── packages/
│   │   ├── core/          # @inkess/memory-core — shared types, constants, utils
│   │   ├── sdk/           # @inkess/memory — client SDK (engine + cache + sync)
│   │   ├── server/        # @inkess/memory-server — Hono sync server
│   │   ├── mcp/           # @inkess/memory-mcp — MCP server adapter
│   │   └── plugins/
│   │       ├── extraction/   # @inkess/plugin-extraction — LLM memory extraction
│   │       ├── retrieval/    # @inkess/plugin-retrieval — index + LLM retrieval
│   │       ├── conflict/     # @inkess/plugin-conflict — conflict detection
│   │       ├── decay/        # @inkess/plugin-decay — forgetting curve decay
│   │       └── consolidation/ # @inkess/plugin-consolidation — short→long-term promotion
│   ├── pnpm-workspace.yaml
│   ├── package.json
│   └── tsconfig.base.json
└── CLAUDE.md
```

## Dev Commands

All commands run from `code/` directory:

```bash
cd code
pnpm install            # Install all dependencies
pnpm build              # Build all packages
pnpm dev                # Dev mode (watch all)
pnpm test               # Run all tests

# Per-package
pnpm --filter @inkess/memory-core build
pnpm --filter @inkess/memory build
pnpm --filter @inkess/memory-server build
pnpm --filter @inkess/memory-server dev     # Start local dev server on :3456
pnpm --filter @inkess/memory-mcp build
pnpm --filter @inkess/plugin-extraction build
pnpm --filter @inkess/plugin-retrieval build
pnpm --filter @inkess/plugin-conflict build
pnpm --filter @inkess/plugin-decay build
pnpm --filter @inkess/plugin-consolidation build
```

## Key Design Decisions

1. **SDK + Server architecture** — Server stores memories, SDK caches locally for zero-latency runtime. Like Git: clone → work locally → push.
2. **Plugin-based memory intelligence** — Core engine only handles cache, sync, plugin lifecycle. All memory logic (extraction, retrieval, decay, conflict) is in plugins.
3. **File storage, no vector DB** — Server uses Cloudflare R2 (files) + KV (indexes). No Pinecone/Qdrant dependency.
4. **LLM on client side** — Server has zero LLM cost. Users bring their own LLM keys.
5. **Hono for server** — Supports Cloudflare Workers, Vercel, Node.js. ~14KB.
6. **pnpm workspace monorepo** — Simple, no Turborepo/Nx overhead.

## Architecture

- **Core engine (SDK)**: InkessMemory → PluginManager → [Plugins]
- **Plugins communicate via hooks**: onBeforeExtract → onAfterExtract → onBeforeSave → onAfterSave
- **Scheduled tasks**: decay + consolidation run on timers via PluginManager
- **Sync flow**: SDK.init() pulls from Server → local cache. Changes push async in background.
- **Memory layers**: working → short-term → long-term → archive (human-like memory model)
- **Middleware**: `memory.wrap(llmCall)` auto-injects memories + extracts new ones
- **Import/Export**: `memory.export()` / `memory.importData(data)` for portability

## Data Storage

- **Server (R2)**: `{api_key_hash}/memories/{layer}/{type}/{id}.json`
- **Server (KV)**: `{api_key_hash}:index:{entity|topic|timeline|graph}`
- **SDK disk cache**: `.inkess-cache/memories.json`, `indexes.json`, `sync-state.json`

## API Key Format

`imk_` prefix + 32 bytes random hex. Server stores SHA-256 hash only.

## Default Ports

- Dev server: 3456
