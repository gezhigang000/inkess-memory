// Main client
export { InkessMemory } from './client.js'
export type { MemoryStats, RetrieveOptions, ExportData, ImportResult } from './client.js'

// Plugin system
export { PluginManager } from './plugin/plugin-manager.js'
export type { MemoryPlugin, PluginContext, ScheduledTask } from './plugin/types.js'

// Cache
export { MemoryCache } from './cache/memory-cache.js'
export { DiskCache } from './cache/disk-cache.js'
export type { SyncState, DiskCacheData } from './cache/disk-cache.js'

// Sync
export { SyncQueue } from './sync/sync-queue.js'
export { SyncEngine, SyncError } from './sync/sync-engine.js'

// LLM providers
export {
  createLLMProvider,
  AnthropicProvider,
  OpenAIProvider,
  CustomProvider,
} from './llm/index.js'
export type {
  LLMProviderInterface,
  GenerateOptions,
  LLMConfig,
  LLMProviderType,
} from './llm/index.js'

// Logger
export { ConsoleLogger } from './logger.js'

// Re-export core types for convenience
export type {
  Memory,
  MemoryType,
  MemoryStatus,
  MemoryLayer,
  MemorySource,
  MemoryMetadata,
  MemoryCacheInterface,
  Message,
  IndexData,
  EntityIndex,
  TopicIndex,
  TimelineEntry,
  GraphIndex,
  SyncChanges,
  SyncResult,
  SyncConflict,
  SyncPullRequest,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  InkessMemoryConfig,
  ServerConfig,
  CacheConfig,
  MemoryOptions,
  Logger,
  LogLevel,
} from '@inkess/memory-core'
