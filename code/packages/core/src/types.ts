// ===== Memory Types =====

export type MemoryType = 'fact' | 'episode' | 'pattern' | 'relation'

export type MemoryStatus = 'active' | 'archived' | 'deprecated'

export type MemoryLayer = 'working' | 'short-term' | 'long-term' | 'archive'

export interface MemorySource {
  session_id: string
  timestamp: string
  context_snippet: string
}

export interface MemoryMetadata {
  entities: string[]
  topics: string[]
  confidence: number
  access_count: number
  last_accessed: string
  decay_score: number
}

export interface Memory {
  id: string
  type: MemoryType
  layer: MemoryLayer
  content: string
  summary: string
  source: MemorySource
  metadata: MemoryMetadata
  links: string[]
  created_at: string
  updated_at: string
  version: number
  status: MemoryStatus
}

// ===== Index Types =====

export interface EntityIndex {
  [entity: string]: string[] // entity → memory IDs
}

export interface TopicIndex {
  [topic: string]: string[] // topic → memory IDs
}

export interface TimelineEntry {
  time: string
  id: string
}

export interface GraphIndex {
  [memoryId: string]: string[] // memory ID → linked memory IDs
}

export interface IndexData {
  entities: EntityIndex
  topics: TopicIndex
  timeline: TimelineEntry[]
  graph: GraphIndex
}

// ===== Sync Types =====

export interface SyncPullRequest {
  since?: string // sync token or timestamp
}

export interface SyncPullResponse {
  memories: Memory[]
  deleted: string[]
  indexes: IndexData
  sync_token: string
}

export interface SyncPushRequest {
  created: Memory[]
  updated: Memory[]
  deleted: string[]
  indexes: IndexData
  sync_token: string
}

export interface SyncPushResponse {
  sync_token: string
  conflicts?: SyncConflict[]
}

export interface SyncConflict {
  memory_id: string
  local_version: number
  remote_version: number
  remote_memory: Memory
}

export interface SyncChanges {
  created: Memory[]
  updated: Memory[]
  deleted: string[]
}

export interface SyncResult {
  sync_token: string
  conflicts: SyncConflict[]
  pushed: { created: number; updated: number; deleted: number }
}

// ===== Message Types =====

export interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
}

// ===== Plugin Types =====

export interface MemoryPlugin {
  name: string
  version: string
  description?: string

  // Lifecycle hooks
  onInit?(ctx: PluginContext): Promise<void>
  onClose?(ctx: PluginContext): Promise<void>

  // Extraction hooks
  onBeforeExtract?(messages: Message[], ctx: PluginContext): Promise<Message[]>
  onAfterExtract?(memories: Memory[], ctx: PluginContext): Promise<Memory[]>

  // Retrieval hooks
  onBeforeRetrieve?(query: string, ctx: PluginContext): Promise<string>
  onAfterRetrieve?(memories: Memory[], query: string, ctx: PluginContext): Promise<Memory[]>

  // Save hooks
  onBeforeSave?(memory: Memory, ctx: PluginContext): Promise<Memory | null>
  onAfterSave?(memory: Memory, ctx: PluginContext): Promise<void>

  // Sync hooks
  onBeforeSync?(changes: SyncChanges, ctx: PluginContext): Promise<SyncChanges>
  onAfterSync?(result: SyncResult, ctx: PluginContext): Promise<void>

  // Scheduled tasks
  scheduledTasks?: ScheduledTask[]

  // Custom methods exposed on the memory instance
  methods?: Record<string, (ctx: PluginContext, ...args: any[]) => any>
}

export interface PluginContext {
  cache: MemoryCacheInterface
  llm: LLMProviderInterface
  logger: Logger
  config: Record<string, any>
  getPlugin(name: string): MemoryPlugin | undefined
}

export interface ScheduledTask {
  name: string
  interval: number // seconds
  handler: (ctx: PluginContext) => Promise<void>
}

// ===== LLM Provider Types =====

export interface LLMProviderInterface {
  generate(prompt: string, options?: GenerateOptions): Promise<string>
  generateJSON<T>(prompt: string, schema: Record<string, any>, options?: GenerateOptions): Promise<T>
}

export interface GenerateOptions {
  temperature?: number
  maxTokens?: number
  systemPrompt?: string
}

export type LLMProviderType = 'anthropic' | 'openai' | 'custom'

export interface LLMConfig {
  provider: LLMProviderType
  model?: string
  apiKey?: string
  baseURL?: string
}

// ===== Cache Interface =====

export interface MemoryCacheInterface {
  get(id: string): Memory | undefined
  getAll(): Memory[]
  getByEntity(entity: string): Memory[]
  getByTopic(topic: string): Memory[]
  getByType(type: MemoryType): Memory[]
  getByLayer(layer: MemoryLayer): Memory[]
  set(memory: Memory): void
  delete(id: string): boolean
  has(id: string): boolean
  size(): number
  getIndexes(): IndexData
  updateIndexes(indexes: IndexData): void
}

// ===== Logger =====

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface Logger {
  debug(message: string, ...args: any[]): void
  info(message: string, ...args: any[]): void
  warn(message: string, ...args: any[]): void
  error(message: string, ...args: any[]): void
}

// ===== Config Types =====

export interface ServerConfig {
  apiKey: string
  endpoint?: string
}

export interface CacheConfig {
  diskPath?: string
  maxMemoryItems?: number
}

export interface MemoryOptions {
  autoExtract?: boolean
  consolidationInterval?: number
  decayEnabled?: boolean
  maxWorkingMemory?: number
  maxRetrievalResults?: number
  syncInterval?: number
}

export interface InkessMemoryConfig {
  server: ServerConfig
  llm: LLMConfig
  cache?: CacheConfig
  options?: MemoryOptions
  plugins?: MemoryPlugin[]
}
