# Inkess Memory - 技术架构文档

## 技术栈总览

| 层级 | 技术选型 | 理由 |
|------|---------|------|
| **语言** | TypeScript | AI 生态友好，前后端统一，类型安全 |
| **SDK 运行时** | Node.js 18+ | 生态成熟，LLM SDK 支持好 |
| **Server 框架** | Hono | 轻量，支持 Cloudflare Workers / Vercel / Node.js 多平台部署 |
| **Server 存储** | Cloudflare R2（默认） | S3 兼容的对象存储，按用量计费，全球边缘访问 |
| **索引存储** | Cloudflare KV | 低延迟键值存储，适合索引数据的快速读取 |
| **鉴权** | API Key + HMAC 签名 | 简单可靠，无需用户注册系统 |
| **包管理** | pnpm | Monorepo 友好，磁盘效率高 |
| **构建工具** | tsc（plain TypeScript compiler） | ESM 单格式输出，够用即可 |
| **测试** | Vitest | 与 TypeScript 原生集成，速度快 |
| **Monorepo** | pnpm workspace | 统一管理 SDK / Server / MCP 多个包 |

### 技术决策记录

| 决策 | 选择 | 放弃 | 原因 |
|------|------|------|------|
| 记忆能力架构 | 插件化 | 单体内置 | 按需加载、可替换、可扩展，核心引擎保持稳定 |
| Server 框架 | Hono | Express / Fastify | Hono 原生支持 Cloudflare Workers 等边缘运行时，包体积极小（~14KB） |
| 对象存储 | Cloudflare R2 | S3 / 本地文件系统 | R2 无出口流量费，S3 兼容 API，与 Workers 原生集成 |
| 索引存储 | Cloudflare KV | SQLite / Redis | KV 与 Workers 原生集成，全球边缘读取延迟 <10ms |
| SDK 本地缓存 | 内存 + 可选磁盘 | SQLite / LevelDB | 零依赖，记忆量级不大（千级），内存足够 |
| 包格式 | ESM 单格式 | ESM + CJS 双格式 | 目标 Node.js 18+，ESM 足够；降低构建复杂度 |
| Monorepo | pnpm workspace | Turborepo / Nx | 够用即可，不引入额外构建复杂度 |

## 项目结构

```
inkess-memory/
├── CLAUDE.md
├── docs/
│   ├── product-design.md
│   ├── tech-architecture.md
│   ├── visual-standard.md
│   ├── visual-prototype.html
│   └── project-progress.md
│
├── code/                        # 应用源码目录
│   ├── packages/
│   │   ├── core/                    # @inkess/memory-core（共享类型和工具）
│   │   ├── src/
│   │   │   ├── types.ts         #   Memory, MemoryType, IndexData 等类型定义
│   │   │   ├── constants.ts     #   常量（衰减参数、默认配置）
│   │   │   ├── utils.ts         #   记忆 ID 生成（randomUUID）、时间戳工具
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── sdk/                     # @inkess/memory（客户端 SDK）
│   │   ├── src/
│   │   │   ├── client.ts        #   InkessMemory 主类（核心引擎）
│   │   │   ├── plugin/
│   │   │   │   ├── types.ts           # MemoryPlugin 接口定义
│   │   │   │   ├── plugin-manager.ts  # 插件注册、生命周期、钩子调度
│   │   │   │   └── index.ts
│   │   │   ├── cache/
│   │   │   │   ├── memory-cache.ts    # 内存缓存（Map 结构）
│   │   │   │   ├── disk-cache.ts      # 磁盘缓存（JSON 文件）
│   │   │   │   └── index.ts
│   │   │   ├── sync/
│   │   │   │   ├── sync-engine.ts     # 同步引擎（pull/push/冲突处理）
│   │   │   │   └── sync-queue.ts      # 离线变更队列
│   │   │   ├── llm/
│   │   │   │   ├── provider.ts        # LLM Provider 抽象接口
│   │   │   │   ├── anthropic.ts       # Anthropic 适配
│   │   │   │   ├── openai.ts          # OpenAI 适配
│   │   │   │   └── custom.ts          # 自定义 Provider 适配
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── plugins/                 # 官方记忆能力插件
│   │   ├── extraction/          # @inkess/plugin-extraction（记忆提取）
│   │   │   ├── src/
│   │   │   │   ├── plugin.ts          # ExtractionPlugin 实现
│   │   │   │   ├── prompts.ts         # 提取用的 prompt 模板
│   │   │   │   └── index.ts
│   │   │   └── package.json
│   │   │
│   │   ├── retrieval/           # @inkess/plugin-retrieval（记忆检索）
│   │   │   ├── src/
│   │   │   │   ├── plugin.ts          # RetrievalPlugin 实现
│   │   │   │   ├── index-store.ts     # 本地索引管理
│   │   │   │   ├── prompts.ts         # 检索评分用的 prompt 模板
│   │   │   │   └── index.ts
│   │   │   └── package.json
│   │   │
│   │   ├── decay/               # @inkess/plugin-decay（记忆衰减）
│   │   │   ├── src/
│   │   │   │   ├── plugin.ts          # DecayPlugin 实现
│   │   │   │   └── index.ts
│   │   │   └── package.json
│   │   │
│   │   ├── consolidation/       # @inkess/plugin-consolidation（记忆整合）
│   │   │   ├── src/
│   │   │   │   ├── plugin.ts          # ConsolidationPlugin 实现
│   │   │   │   ├── prompts.ts         # 整合用的 prompt 模板
│   │   │   │   └── index.ts
│   │   │   └── package.json
│   │   │
│   │   └── conflict/            # @inkess/plugin-conflict（冲突检测与纠错）
│   │       ├── src/
│   │       │   ├── plugin.ts          # ConflictPlugin 实现
│   │       │   ├── prompts.ts         # 冲突判断用的 prompt 模板
│   │       │   └── index.ts
│   │       └── package.json
│   │
│   ├── server/                  # @inkess/memory-server（同步服务）
│   │   ├── src/
│   │   │   ├── app.ts           #   Hono 应用入口
│   │   │   ├── routes/
│   │   │   │   ├── sync.ts      #     /api/v1/sync/pull, push
│   │   │   │   ├── stats.ts     #     /api/v1/stats
│   │   │   │   └── keys.ts      #     /api/v1/keys
│   │   │   ├── middleware/
│   │   │   │   ├── auth.ts      #     API Key 鉴权中间件
│   │   │   │   └── rate-limit.ts#     限流
│   │   │   ├── storage/
│   │   │   │   ├── interface.ts #     存储抽象接口
│   │   │   │   ├── r2.ts        #     Cloudflare R2 实现
│   │   │   │   ├── kv.ts        #     Cloudflare KV 实现（索引）
│   │   │   │   └── local.ts     #     本地文件系统实现（开发/自部署）
│   │   │   └── index.ts
│   │   ├── wrangler.toml        #   Cloudflare Workers 配置
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── mcp/                     # @inkess/memory-mcp（MCP Server）
│       ├── src/
│       │   ├── server.ts        #   MCP Server 入口
│       │   ├── tools/
│       │   │   ├── retrieve.ts  #     memory_retrieve 工具
│       │   │   ├── save.ts      #     memory_save 工具
│       │   │   └── process.ts   #     memory_process 工具
│       │   └── index.ts
│       ├── package.json
│       └── tsconfig.json
│
├── pnpm-workspace.yaml
├── package.json                 # 根 package.json（workspace scripts）
└── tsconfig.base.json           # 共享 TypeScript 配置
```

## 模块架构

### 模块依赖关系

```
┌──────────────────────────────────────────────────────────────┐
│                      @inkess/memory-mcp                      │
│                    （MCP Server 适配层）                       │
└──────────────────────┬───────────────────────────────────────┘
                       │ 依赖
┌──────────────────────▼───────────────────────────────────────┐
│                      @inkess/memory                          │
│                    （核心引擎 SDK）                            │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │              Plugin Manager（插件调度器）                 │ │
│  │  onInit → onBeforeExtract → onAfterExtract → ...       │ │
│  └────────────────────┬────────────────────────────────────┘ │
│                       │ 调度                                  │
│  ┌────────────────────▼────────────────────────────────────┐ │
│  │                   已注册的插件                            │ │
│  │  ┌───────────┐ ┌───────────┐ ┌──────┐ ┌─────────────┐  │ │
│  │  │Extraction │ │ Retrieval │ │Decay │ │Consolidation│  │ │
│  │  └───────────┘ └───────────┘ └──────┘ └─────────────┘  │ │
│  │  ┌──────────┐ ┌──────────────────────────────────────┐  │ │
│  │  │ Conflict │ │  第三方 / 用户自定义插件              │  │ │
│  │  └──────────┘ └──────────────────────────────────────┘  │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                              │
│  ┌─────────┐ ┌──────────┐ ┌──────────────────────────────┐  │
│  │  Cache   │ │   Sync   │ │   LLM Providers              │  │
│  │(本地缓存)│ │  Engine   │ │ (Anthropic/OpenAI/Custom)    │  │
│  └─────────┘ └────┬─────┘ └──────────────────────────────┘  │
└───────────────────┼──────────────────────────────────────────┘
                    │ HTTP API                    │ 依赖
┌───────────────────▼──────────┐  ┌──────────────▼─────────────┐
│  @inkess/memory-server       │  │  @inkess/memory-core        │
│  （同步服务）                  │  │  （共享类型）                │
│  ┌────────┐ ┌──────────────┐ │  │  Types / Constants / Utils  │
│  │  Auth  │ │   Storage    │ │  │  PluginInterface            │
│  │        │ │  R2 / KV     │ │  └────────��───────────────────┘
│  └────────┘ └──────────────┘ │
└──────────────────────────────┘
```

### 各模块职责

#### @inkess/memory-core
- 类型定义：`Memory`, `MemoryType`, `IndexData`, `SyncPayload`, `MemoryPlugin` 等
- 插件接口：`MemoryPlugin` 接口定义、`PluginContext` 类型
- 常量：衰减参数默认值、记忆分层名称
- 工具函数：记忆 ID 生成、时间戳处理

#### @inkess/memory（核心引擎 SDK）
- **Client** — 主入口类 `InkessMemory`，管理初始化、API 暴露、生命周期
- **Plugin Manager** — 插件注册、生命周期管理、钩子链调度
- **Cache** — 本地缓存层，内存 Map + 可选磁盘 JSON 文件
- **Sync Engine** — 与 Server 的同步逻辑：pull/push/冲突检测/离线队列
- **LLM Providers** — 多 LLM 适配层，统一接口，供插件调用

核心引擎**不包含任何记忆智能逻辑**（提取、检索、衰减等），这些全部由插件实现。

#### 官方插件（packages/plugins/）

| 插件 | 包名 | 职责 |
|------|------|------|
| **Extraction** | `@inkess/plugin-extraction` | LLM 驱动的自动记忆提取 |
| **Retrieval** | `@inkess/plugin-retrieval` | 索引查询 + LLM 评分的记忆检索 |
| **Decay** | `@inkess/plugin-decay` | 遗忘曲线衰减计算 |
| **Consolidation** | `@inkess/plugin-consolidation` | 短期记忆整合为长期记忆 |
| **Conflict** | `@inkess/plugin-conflict` | 记忆冲突检测与自动纠错 |

#### @inkess/memory-server
- **Routes** — Hono 路由：sync pull/push、stats、keys 管理
- **Auth Middleware** — API Key 校验、用户空间隔离
- **Storage** — 存储抽象，支持 R2（生产）和本地文件系统（开发）

#### @inkess/memory-mcp
- 将 SDK 能力包装为 MCP 工具（memory_retrieve / memory_save / memory_process）
- 内部实例化 SDK，通过 MCP 协议暴露

## 插件架构设计

### 设计原则

- **核心引擎极简** — 只负责缓存、同步、LLM 调度、插件生命周期管理
- **记忆智能全部插件化** — 提取、检索、衰减、整合、冲突检测均为独立插件
- **插件互不依赖** — 每个插件独立运行，一个崩溃不影响其他
- **可替换** — 不满意官方实现？替换成自己的
- **可组合** — 按需选择需要的能力

### 插件接口

```typescript
// @inkess/memory-core 中定义

interface MemoryPlugin {
  /** 插件唯一标识 */
  name: string

  /** 插件版本 */
  version: string

  /** 插件描述 */
  description?: string

  // ===== 生命周期钩子 =====

  /** SDK 初始化完成后（缓存已加载） */
  onInit?(ctx: PluginContext): Promise<void>

  /** SDK 关闭前 */
  onClose?(ctx: PluginContext): Promise<void>

  // ===== 记忆提取钩子 =====

  /** process() 调用时，LLM 提取前 */
  onBeforeExtract?(messages: Message[], ctx: PluginContext): Promise<Message[]>

  /** LLM 提取后，写入缓存前 */
  onAfterExtract?(memories: Memory[], ctx: PluginContext): Promise<Memory[]>

  // ===== 记忆检索钩子 =====

  /** retrieve() 调用时，检索前 */
  onBeforeRetrieve?(query: string, ctx: PluginContext): Promise<string>

  /** 检索完成后，返回给调用方前 */
  onAfterRetrieve?(memories: Memory[], query: string, ctx: PluginContext): Promise<Memory[]>

  // ===== 记忆写入钩子 =====

  /** 记忆写入缓存前 */
  onBeforeSave?(memory: Memory, ctx: PluginContext): Promise<Memory | null>

  /** 记忆写入缓存后 */
  onAfterSave?(memory: Memory, ctx: PluginContext): Promise<void>

  // ===== 同步钩子 =====

  /** 同步到 Server 前 */
  onBeforeSync?(changes: SyncChanges, ctx: PluginContext): Promise<SyncChanges>

  /** 同步完成后 */
  onAfterSync?(result: SyncResult, ctx: PluginContext): Promise<void>

  // ===== 定时任务 =====

  /** 注册定时任务（如衰减计算、记忆整合） */
  scheduledTasks?: ScheduledTask[]

  // ===== 自定义方法 =====

  /** 注册到 memory 实例上的自定义方法 */
  methods?: Record<string, (ctx: PluginContext, ...args: any[]) => any>
}

interface PluginContext {
  /** 读取本地缓存中的记忆 */
  cache: MemoryCache

  /** 调用 LLM */
  llm: LLMProvider

  /** 插件间共享的日志 */
  logger: Logger

  /** 插件自己的配置 */
  config: Record<string, any>

  /** 读取其他插件暴露的方法（插件间通信） */
  getPlugin(name: string): MemoryPlugin | undefined
}

interface ScheduledTask {
  /** 任务名 */
  name: string
  /** 执行间隔（秒） */
  interval: number
  /** 任务执行函数 */
  handler: (ctx: PluginContext) => Promise<void>
}
```

### 钩子调度机制

```
memory.process(messages)
  │
  │  Plugin Manager 按注册顺序依次调度：
  │
  ├─ plugin-A.onBeforeExtract(messages) → messages'
  ├─ plugin-B.onBeforeExtract(messages') → messages''
  │     （链式传递，每个插件可修改或透传）
  │
  ├─ 核心引擎：调用 LLM 提取记忆
  │     → 候选记忆列表 memories[]
  │
  ├─ plugin-A.onAfterExtract(memories) → memories'
  ├─ plugin-B.onAfterExtract(memories') → memories''
  │     （链式传递，插件可过滤、修改、补充记忆）
  │
  ├─ 对每条记忆：
  │   ├─ plugin-A.onBeforeSave(memory) → memory' | null
  │   ├─ plugin-B.onBeforeSave(memory') → memory'' | null
  │   │     （返回 null = 丢弃该记忆）
  │   ├─ 核心引擎：写入缓存 + 更新索引
  │   ├─ plugin-A.onAfterSave(memory'')
  │   └─ plugin-B.onAfterSave(memory'')
  │
  └─ 核心引擎：加入同步队列
```

**错误隔离：** 单个插件的钩子抛出异常时，Plugin Manager 捕获并记录日志，继续执行后续插件，不中断主流程。

### 插件使用示例

```typescript
import { InkessMemory } from '@inkess/memory'
import { extraction } from '@inkess/plugin-extraction'
import { retrieval } from '@inkess/plugin-retrieval'
import { decay } from '@inkess/plugin-decay'
import { consolidation } from '@inkess/plugin-consolidation'
import { conflict } from '@inkess/plugin-conflict'

const memory = new InkessMemory({
  server: { apiKey: process.env.INKESS_MEMORY_KEY },
  llm: { provider: 'anthropic', apiKey: process.env.ANTHROPIC_API_KEY },

  plugins: [
    // 官方插件 — 按需选择
    extraction(),                        // 自动记忆提取
    retrieval({ maxResults: 10 }),        // 记忆检索
    conflict(),                          // 冲突检测与纠错
    decay({ lambda: 0.1 }),              // 衰减（可配置参数）
    consolidation({ interval: 24 }),     // 整合（24小时周期）
  ]
})

await memory.init()
```

```typescript
// 最小化使用 — 只需要检索，不需要其他能力
const memory = new InkessMemory({
  server: { apiKey: process.env.INKESS_MEMORY_KEY },
  llm: { provider: 'openai', apiKey: process.env.OPENAI_API_KEY },
  plugins: [
    retrieval(),  // 只装检索插件
  ]
})
```

```typescript
// 自定义插件示例 — 敏感信息过滤
const sensitiveFilter = (): MemoryPlugin => ({
  name: 'sensitive-filter',
  version: '1.0.0',

  async onAfterExtract(memories, ctx) {
    // 过滤掉包含敏感信息的记忆
    return memories.filter(m => !containsSensitiveInfo(m.content))
  },

  async onBeforeSave(memory, ctx) {
    // 脱敏处理
    memory.content = maskSensitiveData(memory.content)
    return memory
  }
})

const memory = new InkessMemory({
  server: { apiKey: '...' },
  llm: { provider: 'anthropic', apiKey: '...' },
  plugins: [
    extraction(),
    sensitiveFilter(),   // 自定义插件，在提取后、保存前过滤
    retrieval(),
  ]
})
```

### 官方插件详细设计

#### @inkess/plugin-extraction

实现 `onBeforeExtract` + 核心提取逻辑（通过 `methods` 注册）。

```typescript
// 内部实现简化示意
export const extraction = (config?: ExtractionConfig): MemoryPlugin => ({
  name: 'extraction',
  version: '1.0.0',

  methods: {
    async extract(ctx, messages: Message[]): Promise<Memory[]> {
      // 1. 构造提取 prompt（包含当前记忆摘要用于冲突检测）
      // 2. 调用 ctx.llm.generateJSON() 获取结构化结果
      // 3. 返回候选记忆列表
    }
  }
})
```

#### @inkess/plugin-retrieval

实现 `onBeforeRetrieve` + `onAfterRetrieve`，管理本地索引。

核心能力：实体索引 → 主题索引 → 时间线 → 图遍历 → LLM 评分排序。

#### @inkess/plugin-decay

通过 `scheduledTasks` 注册定时衰减任务。

```typescript
export const decay = (config?: DecayConfig): MemoryPlugin => ({
  name: 'decay',
  version: '1.0.0',

  scheduledTasks: [{
    name: 'decay-calculation',
    interval: config?.interval ?? 3600,  // 默认每小时
    async handler(ctx) {
      // 遍历缓存中所有 active 记忆
      // 计算 decay_score = base_importance × recency × access
      // decay_score < threshold → 标记 archived
    }
  }]
})
```

#### @inkess/plugin-consolidation

通过 `scheduledTasks` 注册整合任务 + `onAfterSave` 监控 short-term 数量。

#### @inkess/plugin-conflict

实现 `onAfterExtract`，在新记忆写入前检查与已有记忆的冲突。

```typescript
export const conflict = (): MemoryPlugin => ({
  name: 'conflict',
  version: '1.0.0',

  async onAfterExtract(memories, ctx) {
    for (const memory of memories) {
      // 查索引找同实体/同主题的已有记忆
      // 调用 LLM 判断：补充 / 更新 / 矛盾
      // 更新 → 标记旧记忆 deprecated，新记忆继承 links
      // 矛盾 → 低置信度的标记 deprecated
    }
    return memories
  }
})
```

## 数据流

### 1. SDK 初始化流程

```
InkessMemory.init()
  │
  ├─ 1. 读取本地磁盘缓存（如果存在）
  │     → 获取 last_sync_token
  │
  ├─ 2. HTTP POST /api/v1/sync/pull { since: last_sync_token }
  │     → Server 鉴权（API Key）
  │     → Server 从 R2 读取该用户的记忆数据
  │     → Server 从 KV 读取索引
  │     → 返回 { memories, deleted, indexes, sync_token }
  │
  ├─ 3. 合并到本地缓存
  │     → 内存 Map 更新
  │     → 本地索引更新
  │     → 处理删除（从缓存移除）
  │     → 写入磁盘缓存（可选）
  │
  └─ 4. 就绪，返回 InkessMemory 实例
```

### 2. 记忆提取流程（对话后）

```
memory.process(messages)
  │
  ├─ 1. Plugin Manager: onBeforeExtract 钩子链
  │     → 各插件预处理 messages
  │
  ├─ 2. extraction 插件：构造提取 prompt
  │     → 包含对话内容 + 当前记忆摘要列表
  │
  ├─ 3. extraction 插件：调用 ctx.llm（客户端 LLM）
  │     → LLM 返回结构化的候选记忆列表
  │     → 每条包含: content, type, entities, topics, confidence
  │
  ├─ 4. Plugin Manager: onAfterExtract 钩子链
  │     → conflict 插件：冲突检测，标记旧记忆 deprecated
  │     → 其他插件：过滤、修改、补充
  │
  ├─ 5. 对每条记忆执行 onBeforeSave → 写入缓存 → onAfterSave
  │     → 生成记忆 ID
  │     → 写入内存 Map
  │     → 更新本地索引（entity/topic/timeline/graph）
  │
  └─ 6. 加入同步队列
        → SyncQueue.push(created: [...], updated: [...], deleted: [...])
        → 后台异步 POST /api/v1/sync/push
```

### 3. 记忆检索流程

```
memory.retrieve(query)
  │
  ├─ 1. Plugin Manager: onBeforeRetrieve 钩子链
  │     → 各插件预处理 query
  │
  ├─ 2. retrieval 插件：解析查询意图（可选，简单查询直接用关键词）
  │     → 调用 ctx.llm 提取 entities, topics, timeRange
  │
  ├─ 3. retrieval 插件：索引查询（全部本地）
  │     → entity-index: entities → memory IDs
  │     → topic-index: topics → memory IDs
  │     → timeline: timeRange → memory IDs
  │     → graph: 关联记忆 IDs
  │     → 合并去重，得到候选 ID 集合
  │
  ├─ 4. retrieval 插件：读取候选记忆（从本地缓存）
  │     → 按 decay_score 预排序，截取 Top-N
  │     → LLM 相关性评分（大量候选时启用）
  │
  ├─ 5. Plugin Manager: onAfterRetrieve 钩子链
  │     → 各插件后处理结果
  │
  └─ 6. 返回 Top-K 结果
        → 更新 access_count 和 last_accessed
```

### 4. 后台同步流程

```
SyncEngine (定时 / 变更触发)
  │
  ├─ 检查 SyncQueue 是否有待同步数据
  │
  ├─ 有 → POST /api/v1/sync/push
  │       → Server 写入 R2（记忆文件）
  │       → Server 更新 KV（索引）
  │       → Server 返回 { sync_token, conflicts? }
  │       → 如有冲突：SDK 本地合并（last-write-wins 或标记）
  │       → 清空已同步的队列项
  │
  └─ 无 → 跳过
```

## Server 存储设计

### Cloudflare R2 存储结构

```
inkess-memory-bucket/
└── {api_key_hash}/                    # 按用户隔离
    ├── memories/
    │   ├── working/
    │   │   └── session-{id}.json
    │   ├── short-term/
    │   │   └── {date}/{memory-id}.json
    │   ├── long-term/
    │   │   ├── facts/{memory-id}.json
    │   │   ├── episodes/{memory-id}.json
    │   │   ├── patterns/{memory-id}.json
    │   │   └── relations/{memory-id}.json
    │   └── archive/
    │       └── {memory-id}.json
    └── meta/
        └── sync-log.json              # 同步历史（用于增量同步）
```

### Cloudflare KV 键设计

```
索引数据（快速读取）:
  {api_key_hash}:index:entity    → JSON (entity-index)
  {api_key_hash}:index:topic     → JSON (topic-index)
  {api_key_hash}:index:timeline  → JSON (timeline)
  {api_key_hash}:index:graph     → JSON (graph)

元数据:
  {api_key_hash}:meta:stats      → JSON (记忆统计)
  {api_key_hash}:meta:last_sync  → string (最后同步时间)

API Key 映射:
  apikey:{api_key}               → JSON { user_id, created_at, permissions }
```

### 本地文件系统实现（开发/自部署）

开发环境和自部署场景使用本地文件系统，目录结构与 R2 一致：

```
./data/
└── {api_key_hash}/
    ├── memories/
    │   └── ... (同 R2 结构)
    └── indexes/
        ├── entity-index.json
        ├── topic-index.json
        ├── timeline.json
        └── graph.json
```

## LLM Provider 抽象

### 统一接口

```typescript
interface LLMProvider {
  // 基础文本生成
  generate(prompt: string, options?: GenerateOptions): Promise<string>

  // 结构化输出（用于记忆提取和评分）
  generateJSON<T>(prompt: string, schema: JSONSchema, options?: GenerateOptions): Promise<T>
}

interface GenerateOptions {
  temperature?: number     // 默认 0，记忆操作需要确定性
  maxTokens?: number
  systemPrompt?: string
}
```

### Provider 适配

```typescript
// Anthropic
class AnthropicProvider implements LLMProvider {
  // 使用 @anthropic-ai/sdk
  // 结构化输出通过 tool_use 实现
}

// OpenAI
class OpenAIProvider implements LLMProvider {
  // 使用 openai SDK
  // 结构化输出通过 response_format: { type: "json_schema" } 实现
}

// Custom（兼容 OpenAI API 格式的任意 provider）
class CustomProvider implements LLMProvider {
  // 接受 baseURL + apiKey
  // 适配 Ollama、DeepSeek、Groq 等
}
```

## SDK 本地缓存设计

### 内存缓存

```typescript
class MemoryCache {
  private memories: Map<string, Memory>           // ID → 记忆对象
  private entityIndex: Map<string, Set<string>>   // 实体 → 记忆ID集合
  private topicIndex: Map<string, Set<string>>    // 主题 → 记忆ID集合
  private timeline: Array<{ time: string, id: string }>  // 时间排序
  private graph: Map<string, Set<string>>         // 记忆ID → 关联ID集合
}
```

### 磁盘缓存

```
.inkess-cache/
├── memories.json       # 全部记忆数据（压缩）
├── indexes.json        # 索引数据
└── sync-state.json     # 同步状态 { sync_token, pending_changes }
```

磁盘缓存用于：
- SDK 重启时快速恢复（不必每次从 Server 全量拉取）
- 离线场景暂存未同步的变更

## MCP Server 设计

### 暴露的工具

| 工具名 | 描述 | 参数 |
|--------|------|------|
| `memory_retrieve` | 检索相关记忆 | `query: string, limit?: number` |
| `memory_save` | 手动保存一条记忆 | `content: string, type?: string, topics?: string[]` |
| `memory_process` | 处理对话并自动提取记忆 | `messages: Message[]` |
| `memory_stats` | 查看记忆统计 | 无 |

### MCP 配置示例（Claude Desktop）

```json
{
  "mcpServers": {
    "inkess-memory": {
      "command": "npx",
      "args": ["@inkess/memory-mcp"],
      "env": {
        "INKESS_MEMORY_KEY": "your-api-key",
        "LLM_PROVIDER": "anthropic",
        "ANTHROPIC_API_KEY": "your-anthropic-key"
      }
    }
  }
}
```

## 安全设计

### API Key 安全
- API Key 格式：`imk_` 前缀 + 32 字节随机字符串
- Server 端存储 Key 的 SHA-256 哈希，不存储明文
- 每个 Key 独立的存储命名空间

### 传输安全
- 所有 API 通信强制 HTTPS
- 请求签名（可选）：`X-Inkess-Signature: HMAC-SHA256(body, key_secret)`

### 存储安全
- R2/KV 按 key_hash 隔离，无法跨用户访问
- 记忆内容可选 AES-256 加密存储（Phase 3）

### 限流
- 每个 API Key 默认限制：60 req/min
- sync/push 限制：10 req/min（防止恶意刷写）

## 错误处理

### SDK 端

```typescript
// 网络错误 → 降级为离线模式
// LLM 调用失败 → 跳过本次提取/评分，不影响主流程
// 缓存损坏 → 从 Server 全量重新拉取
```

### Server 端

```typescript
// R2 写入失败 → 返回 500，SDK 重试
// KV 读取失败 → 降级返回空索引，SDK 用本地索引
// 鉴权失败 → 返回 401
// 限流 → 返回 429 + Retry-After
```

## 开发命令

```bash
# 安装依赖
pnpm install

# 开发模式
pnpm dev                    # 同时启动 SDK watch + Server dev
pnpm --filter sdk dev       # 仅 SDK
pnpm --filter server dev    # 仅 Server（本地文件系统模式）
pnpm --filter mcp dev       # 仅 MCP Server

# 构建
pnpm build                  # 构建全部包
pnpm --filter sdk build     # 仅构建 SDK

# 测试
pnpm test                   # 全部测试
pnpm --filter sdk test      # 仅 SDK 测试

# 发布
pnpm --filter sdk publish   # 发布 SDK 到 npm

# Server 部署
pnpm --filter server deploy # 部署到 Cloudflare Workers
```
