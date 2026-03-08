import type { LogLevel, Logger } from '@inkess/memory-core'

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
}

export class ConsoleLogger implements Logger {
  private level: number
  private prefix: string

  constructor(level: LogLevel = 'info', prefix = '[inkess]') {
    this.level = LOG_LEVELS[level]
    this.prefix = prefix
  }

  debug(message: string, ...args: unknown[]): void {
    if (this.level <= LOG_LEVELS.debug) {
      console.debug(`${this.prefix} [DEBUG]`, message, ...args)
    }
  }

  info(message: string, ...args: unknown[]): void {
    if (this.level <= LOG_LEVELS.info) {
      console.info(`${this.prefix} [INFO]`, message, ...args)
    }
  }

  warn(message: string, ...args: unknown[]): void {
    if (this.level <= LOG_LEVELS.warn) {
      console.warn(`${this.prefix} [WARN]`, message, ...args)
    }
  }

  error(message: string, ...args: unknown[]): void {
    if (this.level <= LOG_LEVELS.error) {
      console.error(`${this.prefix} [ERROR]`, message, ...args)
    }
  }

  setLevel(level: LogLevel): void {
    this.level = LOG_LEVELS[level]
  }
}
