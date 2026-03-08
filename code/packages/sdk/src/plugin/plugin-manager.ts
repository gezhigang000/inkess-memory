import type {
  Logger,
  Memory,
  MemoryPlugin,
  Message,
  PluginContext,
  ScheduledTask,
  SyncChanges,
  SyncResult,
} from '@inkess/memory-core'

export class PluginManager {
  private plugins: MemoryPlugin[] = []
  private timers: Map<string, ReturnType<typeof setInterval>> = new Map()
  private logger: Logger

  constructor(logger: Logger) {
    this.logger = logger
  }

  register(plugin: MemoryPlugin): void {
    const existing = this.plugins.find((p) => p.name === plugin.name)
    if (existing) {
      this.logger.warn(
        `Plugin "${plugin.name}" is already registered, skipping duplicate`
      )
      return
    }
    this.plugins.push(plugin)
    this.logger.info(
      `Plugin registered: ${plugin.name}@${plugin.version}`
    )
  }

  getPlugin(name: string): MemoryPlugin | undefined {
    return this.plugins.find((p) => p.name === name)
  }

  getPlugins(): ReadonlyArray<MemoryPlugin> {
    return this.plugins
  }

  // --- Lifecycle ---

  async init(ctx: PluginContext): Promise<void> {
    for (const plugin of this.plugins) {
      if (plugin.onInit) {
        try {
          await plugin.onInit(ctx)
          this.logger.debug(`Plugin "${plugin.name}" initialized`)
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" failed to initialize`,
            err
          )
        }
      }
    }
  }

  async close(ctx: PluginContext): Promise<void> {
    this.stopScheduledTasks()
    for (const plugin of this.plugins) {
      if (plugin.onClose) {
        try {
          await plugin.onClose(ctx)
          this.logger.debug(`Plugin "${plugin.name}" closed`)
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" failed to close`,
            err
          )
        }
      }
    }
  }

  // --- Scheduled Tasks ---

  startScheduledTasks(ctx: PluginContext): void {
    for (const plugin of this.plugins) {
      if (!plugin.scheduledTasks) continue
      for (const task of plugin.scheduledTasks) {
        const key = `${plugin.name}:${task.name}`
        if (this.timers.has(key)) {
          this.logger.warn(`Scheduled task "${key}" already running, skipping`)
          continue
        }
        const intervalMs = task.interval * 1000
        const timer = setInterval(() => {
          this.runScheduledTask(plugin.name, task, ctx)
        }, intervalMs)
        // Avoid keeping the Node.js process alive solely for timers
        if (typeof timer === 'object' && 'unref' in timer) {
          timer.unref()
        }
        this.timers.set(key, timer)
        this.logger.debug(
          `Scheduled task "${key}" started (every ${task.interval}s)`
        )
      }
    }
  }

  stopScheduledTasks(): void {
    for (const [key, timer] of this.timers) {
      clearInterval(timer)
      this.logger.debug(`Scheduled task "${key}" stopped`)
    }
    this.timers.clear()
  }

  private async runScheduledTask(
    pluginName: string,
    task: ScheduledTask,
    ctx: PluginContext
  ): Promise<void> {
    try {
      await task.handler(ctx)
    } catch (err) {
      this.logger.error(
        `Scheduled task "${pluginName}:${task.name}" failed`,
        err
      )
    }
  }

  // --- Hook Runners ---

  /**
   * Chain execution: each plugin's result feeds into the next.
   * Used for hooks that transform a value through a pipeline.
   */
  async runHook<T>(
    hookName: keyof MemoryPlugin,
    initial: T,
    ...args: unknown[]
  ): Promise<T> {
    let value = initial
    for (const plugin of this.plugins) {
      const hook = plugin[hookName]
      if (typeof hook === 'function') {
        try {
          const result = await (hook as Function).call(plugin, value, ...args)
          if (result !== undefined) {
            value = result as T
          }
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" hook "${String(hookName)}" failed`,
            err
          )
        }
      }
    }
    return value
  }

  /**
   * Filter execution: if any plugin returns null, the item is filtered out.
   * Used for hooks like onBeforeSave where a plugin can reject a memory.
   */
  async runHookFilter<T>(
    hookName: keyof MemoryPlugin,
    value: T,
    ...args: unknown[]
  ): Promise<T | null> {
    let current: T | null = value
    for (const plugin of this.plugins) {
      if (current === null) return null
      const hook = plugin[hookName]
      if (typeof hook === 'function') {
        try {
          const result = await (hook as Function).call(
            plugin,
            current,
            ...args
          )
          if (result === null) return null
          if (result !== undefined) {
            current = result as T
          }
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" hook "${String(hookName)}" filter failed`,
            err
          )
        }
      }
    }
    return current
  }

  // --- Typed Hook Helpers ---

  async runBeforeExtract(
    messages: Message[],
    ctx: PluginContext
  ): Promise<Message[]> {
    return this.runHook<Message[]>('onBeforeExtract', messages, ctx)
  }

  async runAfterExtract(
    memories: Memory[],
    ctx: PluginContext
  ): Promise<Memory[]> {
    return this.runHook<Memory[]>('onAfterExtract', memories, ctx)
  }

  async runBeforeRetrieve(
    query: string,
    ctx: PluginContext
  ): Promise<string> {
    return this.runHook<string>('onBeforeRetrieve', query, ctx)
  }

  async runAfterRetrieve(
    memories: Memory[],
    query: string,
    ctx: PluginContext
  ): Promise<Memory[]> {
    return this.runHook<Memory[]>('onAfterRetrieve', memories, query, ctx)
  }

  async runBeforeSave(
    memory: Memory,
    ctx: PluginContext
  ): Promise<Memory | null> {
    return this.runHookFilter<Memory>('onBeforeSave', memory, ctx)
  }

  async runAfterSave(memory: Memory, ctx: PluginContext): Promise<void> {
    for (const plugin of this.plugins) {
      if (plugin.onAfterSave) {
        try {
          await plugin.onAfterSave(memory, ctx)
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" onAfterSave failed`,
            err
          )
        }
      }
    }
  }

  async runBeforeSync(
    changes: SyncChanges,
    ctx: PluginContext
  ): Promise<SyncChanges> {
    return this.runHook<SyncChanges>('onBeforeSync', changes, ctx)
  }

  async runAfterSync(
    result: SyncResult,
    ctx: PluginContext
  ): Promise<void> {
    for (const plugin of this.plugins) {
      if (plugin.onAfterSync) {
        try {
          await plugin.onAfterSync(result, ctx)
        } catch (err) {
          this.logger.error(
            `Plugin "${plugin.name}" onAfterSync failed`,
            err
          )
        }
      }
    }
  }
}
