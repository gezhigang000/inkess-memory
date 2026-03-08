export const DEFAULT_SERVER_ENDPOINT = 'https://api.inkess.com'

export const DEFAULT_OPTIONS: Required<import('./types.js').MemoryOptions> = {
  autoExtract: true,
  consolidationInterval: 24,
  decayEnabled: true,
  maxWorkingMemory: 20,
  maxRetrievalResults: 10,
  syncInterval: 30,
}

export const DEFAULT_CACHE_CONFIG: Required<import('./types.js').CacheConfig> = {
  diskPath: './.inkess-cache',
  maxMemoryItems: 1000,
}

export const MEMORY_LAYERS = ['working', 'short-term', 'long-term', 'archive'] as const

export const MEMORY_TYPES = ['fact', 'episode', 'pattern', 'relation'] as const

export const LONG_TERM_SUBLAYERS = ['facts', 'episodes', 'patterns', 'relations'] as const

export const API_KEY_PREFIX = 'imk_'

export const DECAY_DEFAULTS = {
  lambda: 0.1,
  archiveThreshold: 0.1,
  archiveRetentionDays: 90,
}
