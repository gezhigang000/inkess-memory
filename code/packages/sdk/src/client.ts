import type {
  IndexData,
  InkessMemoryConfig,
  LLMProviderInterface,
  Logger,
  Memory,
  MemoryOptions,
  MemoryPlugin,
  Message,
  PluginContext,
  SyncChanges,
  SyncResult,
} from '@inkess/memory-core'
import {
  DEFAULT_CACHE_CONFIG,
  DEFAULT_OPTIONS,
  DEFAULT_SERVER_ENDPOINT,
  generateMemoryId,
  nowISO,
} from '@inkess/memory-core'

import { MemoryCache } from './cache/memory-cache.js'
import { DiskCache, type SyncState } from './cache/disk-cache.js'
import { SyncQueue } from './sync/sync-queue.js'
import { SyncEngine, SyncError } from './sync/sync-engine.js'
import { PluginManager } from './plugin/plugin-manager.js'
import { createLLMProvider } from './llm/index.js'
import { ConsoleLogger } from './logger.js'

export interface MemoryStats {
  total: number
  byType: Record<string, number>
  byLayer: Record<string, number>
  entities: number
  topics: number
  pendingSync: boolean
}

export interface RetrieveOptions {
  maxResults?: number
  type?: string
  layer?: string
  entity?: string
  topic?: string
}

export interface ExportData {
  version: '1.0'
  exported_at: string
  memories: Memory[]
  indexes: IndexData
}

export interface ImportResult {
  imported: number
  skipped: number
}

export class InkessMemory {
  private config: InkessMemoryConfig
  private options: Required<MemoryOptions>
  private cache: MemoryCache
  private diskCache: DiskCache
  private syncQueue: SyncQueue
  private syncEngine: SyncEngine
  private pluginManager: PluginManager
  private llm: LLMProviderInterface
  private logger: Logger
  private syncToken: string | null = null
  private syncTimer: ReturnType<typeof setInterval> | null = null
  private initialized = false

  constructor(config: InkessMemoryConfig) {
    this.config = config
    this.options = {
      ...DEFAULT_OPTIONS,
      ...config.options,
    }

    this.logger = new ConsoleLogger('info')
    this.cache = new MemoryCache(
      config.cache?.maxMemoryItems ?? DEFAULT_CACHE_CONFIG.maxMemoryItems
    )
    this.diskCache = new DiskCache(
      config.cache?.diskPath ?? DEFAULT_CACHE_CONFIG.diskPath
    )
    this.syncQueue = new SyncQueue()
    this.syncEngine = new SyncEngine({ logger: this.logger })
    this.pluginManager = new PluginManager(this.logger)
    this.llm = createLLMProvider(config.llm)

    // Register plugins
    if (config.plugins) {
      for (const plugin of config.plugins) {
        this.pluginManager.register(plugin)
      }
    }
  }

  /**
   * Initialize the memory system: load disk cache, pull from server, init plugins.
   */
  async init(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('InkessMemory already initialized')
      return
    }

    this.logger.info('Initializing InkessMemory...')

    // 1. Load from disk cache
    const diskData = await this.diskCache.load()
    if (diskData) {
      this.cache.loadFromData(diskData.memories, diskData.indexes)
      this.syncToken = diskData.syncState.syncToken

      // Restore pending sync items
      const pendingCreated = diskData.syncState.pendingCreated
        .map((id) => this.cache.get(id))
        .filter((m): m is Memory => m !== undefined)
      const pendingUpdated = diskData.syncState.pendingUpdated
        .map((id) => this.cache.get(id))
        .filter((m): m is Memory => m !== undefined)
      this.syncQueue.restore(
        pendingCreated,
        pendingUpdated,
        diskData.syncState.pendingDeleted
      )

      this.logger.info(
        `Loaded ${this.cache.size()} memories from disk cache`
      )
    }

    // 2. Pull from server
    try {
      const endpoint =
        this.config.server.endpoint ?? DEFAULT_SERVER_ENDPOINT
      const pullResult = await this.syncEngine.pull(
        this.config.server.apiKey,
        endpoint,
        this.syncToken ?? undefined
      )

      // Apply pulled data
      for (const memory of pullResult.memories) {
        this.cache.set(memory)
      }
      for (const deletedId of pullResult.deleted) {
        this.cache.delete(deletedId)
      }
      if (pullResult.indexes) {
        this.cache.updateIndexes(pullResult.indexes)
      }
      this.syncToken = pullResult.sync_token

      this.logger.info(
        `Synced ${pullResult.memories.length} memories from server`
      )
    } catch (err) {
      if (err instanceof SyncError) {
        this.logger.warn(`Initial sync failed: ${err.message}`)
      } else {
        this.logger.warn('Initial sync failed, continuing with local cache', err)
      }
    }

    // 3. Init plugins
    const ctx = this.createPluginContext()
    await this.pluginManager.init(ctx)
    this.pluginManager.startScheduledTasks(ctx)

    // 4. Start auto-sync timer
    if (this.options.syncInterval > 0) {
      const intervalMs = this.options.syncInterval * 1000
      this.syncTimer = setInterval(() => {
        this.sync().catch((err) => {
          this.logger.error('Auto-sync failed', err)
        })
      }, intervalMs)
      if (typeof this.syncTimer === 'object' && 'unref' in this.syncTimer) {
        this.syncTimer.unref()
      }
    }

    this.initialized = true
    this.logger.info(
      `InkessMemory initialized (${this.cache.size()} memories)`
    )
  }

  /**
   * Process conversation messages through extraction plugins.
   * Returns any newly extracted memories.
   */
  async process(messages: Message[]): Promise<Memory[]> {
    this.ensureInitialized()
    const ctx = this.createPluginContext()

    // Run before-extract hooks (plugins can transform messages)
    const processedMessages = await this.pluginManager.runBeforeExtract(
      messages,
      ctx
    )

    // Call extraction plugin's extract method (if registered)
    let extracted: Memory[] = []
    const extractionPlugin = this.pluginManager.getPlugin('extraction')
    if (extractionPlugin?.methods?.extract) {
      try {
        extracted = await extractionPlugin.methods.extract(
          ctx,
          processedMessages
        )
      } catch (err) {
        this.logger.error('Extraction plugin failed', err)
      }
    }

    // Run after-extract hooks (plugins can filter, enrich, detect conflicts)
    extracted = await this.pluginManager.runAfterExtract(extracted, ctx)

    // Save extracted memories
    const saved: Memory[] = []
    for (const memory of extracted) {
      const result = await this.saveMemory(memory)
      if (result) saved.push(result)
    }

    return saved
  }

  /**
   * Manually save a memory. Input can be a partial Memory or a content string.
   */
  async save(
    input: Partial<Memory> & { content: string }
  ): Promise<Memory | null> {
    this.ensureInitialized()

    const now = nowISO()
    const memory: Memory = {
      id: input.id ?? generateMemoryId(),
      type: input.type ?? 'fact',
      layer: input.layer ?? 'working',
      content: input.content,
      summary: input.summary ?? input.content.slice(0, 200),
      source: input.source ?? {
        session_id: '',
        timestamp: now,
        context_snippet: '',
      },
      metadata: input.metadata ?? {
        entities: [],
        topics: [],
        confidence: 1.0,
        access_count: 0,
        last_accessed: now,
        decay_score: 1.0,
      },
      links: input.links ?? [],
      created_at: input.created_at ?? now,
      updated_at: now,
      version: input.version ?? 1,
      status: input.status ?? 'active',
    }

    return this.saveMemory(memory)
  }

  /**
   * Retrieve memories matching a query, filtered through plugins.
   */
  async retrieve(
    query: string,
    options?: RetrieveOptions
  ): Promise<Memory[]> {
    this.ensureInitialized()
    const ctx = this.createPluginContext()
    const maxResults =
      options?.maxResults ?? this.options.maxRetrievalResults

    // Run before-retrieve hooks (plugins can transform the query)
    const processedQuery = await this.pluginManager.runBeforeRetrieve(
      query,
      ctx
    )

    // Basic retrieval from cache
    let results: Memory[] = []

    if (options?.entity) {
      results = this.cache.getByEntity(options.entity)
    } else if (options?.topic) {
      results = this.cache.getByTopic(options.topic)
    } else {
      // Return all active memories — plugins should rank/filter them
      results = this.cache
        .getAll()
        .filter((m) => m.status === 'active')
    }

    // Apply type/layer filters
    if (options?.type) {
      results = results.filter((m) => m.type === options.type)
    }
    if (options?.layer) {
      results = results.filter((m) => m.layer === options.layer)
    }

    // Run after-retrieve hooks (plugins can rank, score, filter)
    results = await this.pluginManager.runAfterRetrieve(
      results,
      processedQuery,
      ctx
    )

    // Limit results
    results = results.slice(0, maxResults)

    return results
  }

  /**
   * Trigger memory consolidation (via plugins).
   */
  async consolidate(): Promise<void> {
    this.ensureInitialized()
    // Consolidation logic lives in plugins.
    // We trigger it by running a method on plugins that register a 'consolidate' method.
    for (const plugin of this.pluginManager.getPlugins()) {
      if (plugin.methods?.consolidate) {
        try {
          await plugin.methods.consolidate(this.createPluginContext())
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" consolidation failed`,
            err
          )
        }
      }
    }
  }

  /**
   * Trigger memory decay (via plugins).
   */
  async decay(): Promise<void> {
    this.ensureInitialized()
    for (const plugin of this.pluginManager.getPlugins()) {
      if (plugin.methods?.decay) {
        try {
          await plugin.methods.decay(this.createPluginContext())
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" decay failed`,
            err
          )
        }
      }
    }
  }

  /**
   * Manually trigger a sync cycle (push pending changes, then pull).
   */
  async sync(): Promise<SyncResult | null> {
    this.ensureInitialized()

    const endpoint =
      this.config.server.endpoint ?? DEFAULT_SERVER_ENDPOINT
    const apiKey = this.config.server.apiKey
    const ctx = this.createPluginContext()

    let result: SyncResult = {
      sync_token: this.syncToken ?? '',
      conflicts: [],
      pushed: { created: 0, updated: 0, deleted: 0 },
    }

    try {
      // Push pending changes
      if (this.syncQueue.hasPending()) {
        let changes = this.syncQueue.getPending()

        // Run before-sync hooks
        changes = await this.pluginManager.runBeforeSync(changes, ctx)

        const pushResult = await this.syncEngine.push(
          apiKey,
          endpoint,
          changes,
          this.cache.getIndexes(),
          this.syncToken ?? ''
        )

        result.sync_token = pushResult.sync_token
        result.conflicts = pushResult.conflicts ?? []
        result.pushed = {
          created: changes.created.length,
          updated: changes.updated.length,
          deleted: changes.deleted.length,
        }

        this.syncToken = pushResult.sync_token
        this.syncQueue.flush()
      }

      // Pull updates
      const pullResult = await this.syncEngine.pull(
        apiKey,
        endpoint,
        this.syncToken ?? undefined
      )

      for (const memory of pullResult.memories) {
        this.cache.set(memory)
      }
      for (const deletedId of pullResult.deleted) {
        this.cache.delete(deletedId)
      }
      if (pullResult.indexes) {
        this.cache.updateIndexes(pullResult.indexes)
      }
      this.syncToken = pullResult.sync_token
      result.sync_token = pullResult.sync_token

      // Run after-sync hooks
      await this.pluginManager.runAfterSync(result, ctx)

      // Persist to disk
      await this.saveToDisk()

      return result
    } catch (err) {
      this.logger.error('Sync failed', err)
      return null
    }
  }

  /**
   * Return the current sync state.
   */
  syncStatus(): {
    syncToken: string | null
    hasPending: boolean
    pending: { created: number; updated: number; deleted: number }
  } {
    const pending = this.syncQueue.getPending()
    return {
      syncToken: this.syncToken,
      hasPending: this.syncQueue.hasPending(),
      pending: {
        created: pending.created.length,
        updated: pending.updated.length,
        deleted: pending.deleted.length,
      },
    }
  }

  /**
   * Return memory statistics.
   */
  stats(): MemoryStats {
    const all = this.cache.getAll()
    const byType: Record<string, number> = {}
    const byLayer: Record<string, number> = {}

    for (const memory of all) {
      byType[memory.type] = (byType[memory.type] ?? 0) + 1
      byLayer[memory.layer] = (byLayer[memory.layer] ?? 0) + 1
    }

    const indexes = this.cache.getIndexes()

    return {
      total: all.length,
      byType,
      byLayer,
      entities: Object.keys(indexes.entities).length,
      topics: Object.keys(indexes.topics).length,
      pendingSync: this.syncQueue.hasPending(),
    }
  }

  /**
   * Export all memories and indexes as a portable data structure.
   */
  export(): ExportData {
    this.ensureInitialized()
    return {
      version: '1.0',
      exported_at: nowISO(),
      memories: this.cache.getAll(),
      indexes: this.cache.getIndexes(),
    }
  }

  /**
   * Import memories and indexes from an ExportData structure.
   * Skips memories that already exist (by ID).
   */
  importData(data: ExportData): ImportResult {
    this.ensureInitialized()
    let imported = 0
    let skipped = 0
    for (const memory of data.memories) {
      if (this.cache.has(memory.id)) {
        skipped++
      } else {
        this.cache.set(memory)
        this.syncQueue.pushCreated(memory)
        imported++
      }
    }
    if (data.indexes) {
      this.cache.updateIndexes(data.indexes)
    }
    return { imported, skipped }
  }

  /**
   * Delete a memory by ID.
   */
  async delete(id: string): Promise<boolean> {
    this.ensureInitialized()

    const existed = this.cache.delete(id)
    if (existed) {
      this.syncQueue.pushDeleted(id)
      await this.saveToDisk()
    }
    return existed
  }

  /**
   * Update a memory by ID with partial updates.
   */
  async update(
    id: string,
    updates: Partial<Omit<Memory, 'id'>>
  ): Promise<Memory | null> {
    this.ensureInitialized()

    const existing = this.cache.get(id)
    if (!existing) return null

    const updated: Memory = {
      ...existing,
      ...updates,
      id, // Ensure ID is not changed
      updated_at: nowISO(),
      version: existing.version + 1,
      metadata: {
        ...existing.metadata,
        ...(updates.metadata ?? {}),
      },
      source: {
        ...existing.source,
        ...(updates.source ?? {}),
      },
    }

    this.cache.set(updated)
    this.syncQueue.pushUpdated(updated)
    await this.saveToDisk()

    return updated
  }

  /**
   * Get a single memory by ID.
   */
  get(id: string): Memory | undefined {
    return this.cache.get(id) ?? undefined
  }

  /**
   * Close the memory system: flush sync, stop tasks, save to disk, close plugins.
   */
  async close(): Promise<void> {
    if (!this.initialized) return

    this.logger.info('Closing InkessMemory...')

    // Stop auto-sync
    if (this.syncTimer) {
      clearInterval(this.syncTimer)
      this.syncTimer = null
    }

    // Attempt a final sync
    try {
      if (this.syncQueue.hasPending()) {
        await this.sync()
      }
    } catch (err) {
      this.logger.warn('Final sync during close failed', err)
    }

    // Close plugins
    const ctx = this.createPluginContext()
    await this.pluginManager.close(ctx)

    // Save to disk
    await this.saveToDisk()

    this.initialized = false
    this.logger.info('InkessMemory closed')
  }

  /**
   * Wrap an LLM call function to automatically inject relevant memories
   * and extract new memories from the conversation.
   */
  wrap(
    llmCall: (messages: Message[]) => Promise<string>,
  ): (messages: Message[]) => Promise<string> {
    return async (messages: Message[]): Promise<string> => {
      this.ensureInitialized()

      // 1. Build query from the last user message
      const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')
      const query = lastUserMessage?.content ?? ''

      // 2. Retrieve relevant memories
      let relevantMemories: Memory[] = []
      if (query) {
        relevantMemories = await this.retrieve(query)
      }

      // 3. Inject memories as system message
      let augmentedMessages = [...messages]
      if (relevantMemories.length > 0) {
        const memoryContext = relevantMemories
          .map((m) => `- [${m.type}] ${m.content}`)
          .join('\n')

        augmentedMessages = [
          {
            role: 'system' as const,
            content: `Relevant memories about this user:\n${memoryContext}`,
          },
          ...messages,
        ]
      }

      // 4. Call the original LLM function
      const response = await llmCall(augmentedMessages)

      // 5. Extract new memories from the conversation (async, non-blocking)
      const fullConversation: Message[] = [
        ...messages,
        { role: 'assistant' as const, content: response },
      ]
      this.process(fullConversation).catch((err) => {
        this.logger.warn('Background memory extraction failed', err)
      })

      return response
    }
  }

  // --- Private Helpers ---

  private async saveMemory(memory: Memory): Promise<Memory | null> {
    const ctx = this.createPluginContext()

    // Run before-save filter hooks
    const filtered = await this.pluginManager.runBeforeSave(memory, ctx)
    if (filtered === null) {
      this.logger.debug(`Memory ${memory.id} filtered out by plugin`)
      return null
    }

    this.cache.set(filtered)
    this.syncQueue.pushCreated(filtered)

    // Run after-save hooks
    await this.pluginManager.runAfterSave(filtered, ctx)

    // Persist to disk
    await this.saveToDisk()

    return filtered
  }

  private async saveToDisk(): Promise<void> {
    const pendingIds = this.syncQueue.getPendingIds()
    const syncState: SyncState = {
      syncToken: this.syncToken,
      lastSyncAt: nowISO(),
      pendingCreated: pendingIds.created,
      pendingUpdated: pendingIds.updated,
      pendingDeleted: pendingIds.deleted,
    }

    try {
      await this.diskCache.save(this.cache, syncState)
    } catch (err) {
      this.logger.error('Failed to save to disk cache', err)
    }
  }

  private createPluginContext(): PluginContext {
    return {
      cache: this.cache,
      llm: this.llm,
      logger: this.logger,
      config: this.config.options ?? {},
      getPlugin: (name: string) => this.pluginManager.getPlugin(name),
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error(
        'InkessMemory is not initialized. Call init() first.'
      )
    }
  }
}
