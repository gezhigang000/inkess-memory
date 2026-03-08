import type {
  IndexData,
  Logger,
  SyncChanges,
  SyncPullRequest,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '@inkess/memory-core'

export interface SyncEngineOptions {
  logger: Logger
  timeout?: number
}

export class SyncEngine {
  private logger: Logger
  private timeout: number

  constructor(options: SyncEngineOptions) {
    this.logger = options.logger
    this.timeout = options.timeout ?? 30_000
  }

  async pull(
    apiKey: string,
    endpoint: string,
    since?: string
  ): Promise<SyncPullResponse> {
    const url = `${endpoint}/api/v1/sync/pull`
    const body: SyncPullRequest = {}
    if (since) body.since = since

    this.logger.debug(`Pulling from ${url}`, { since })

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeout),
    })

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new SyncError(
        `Pull failed: ${response.status} ${response.statusText}`,
        response.status,
        text
      )
    }

    const data = (await response.json()) as SyncPullResponse
    this.logger.debug(
      `Pull complete: ${data.memories.length} memories, ${data.deleted.length} deleted`
    )
    return data
  }

  async push(
    apiKey: string,
    endpoint: string,
    changes: SyncChanges,
    indexes: IndexData,
    syncToken: string
  ): Promise<SyncPushResponse> {
    const url = `${endpoint}/api/v1/sync/push`
    const body: SyncPushRequest = {
      created: changes.created,
      updated: changes.updated,
      deleted: changes.deleted,
      indexes,
      sync_token: syncToken,
    }

    this.logger.debug(`Pushing to ${url}`, {
      created: changes.created.length,
      updated: changes.updated.length,
      deleted: changes.deleted.length,
    })

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeout),
    })

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new SyncError(
        `Push failed: ${response.status} ${response.statusText}`,
        response.status,
        text
      )
    }

    const data = (await response.json()) as SyncPushResponse
    this.logger.debug(`Push complete: token=${data.sync_token}`, {
      conflicts: data.conflicts?.length ?? 0,
    })
    return data
  }
}

export class SyncError extends Error {
  readonly statusCode: number
  readonly responseBody: string

  constructor(message: string, statusCode: number, responseBody: string) {
    super(message)
    this.name = 'SyncError'
    this.statusCode = statusCode
    this.responseBody = responseBody
  }
}
