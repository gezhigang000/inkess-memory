# Inkess Memory - 产品设计文档

## 产品定位

Inkess Memory 是一个面向 LLM 应用开发者的**记忆管理 SDK + 云端同步服务**，以 TypeScript 编写，采用 **SDK + Server** 架构。

核心理念：**仿人类记忆系统，超越人类记忆能力**。

### 架构模式：远程存储 + 本地运行时

类似 Git 的模型 — 从 Server 拉取记忆到本地，运行时全部本地操作（零延迟），后台异步同步回 Server。

**核心优势：**
- **一个 API Key，记忆跟人走** — 切换项目、切换电脑，init 一次即恢复全部记忆
- **运行时零网络延迟** — 检索和提取都在本地完成，LLM 由客户端调用
- **Server 极简** — 只负责存储、同步、鉴权，无需 LLM 成本
- **离线友好** — 断网也能用本地缓存，联网后自动同步
- **人类可读** — 记忆文件结构清晰，可直接查看和调试

不同于 Mem0（依赖向量数据库）、Zep（依赖图数据库）、Letta/MemGPT（需要独立运行时），Inkess Memory 采用**文件存储 + 分层目录结构 + LLM 驱动检索**的方案。

## 竞品分析与差异化

| 维度 | Mem0 | Zep | Letta/MemGPT | **Inkess Memory** |
|------|------|-----|--------------|-------------------|
| 架构 | SDK + 云服务 | 云服务 | 独立运行时 | **SDK(本地运行时) + 云同步** |
| 存储 | 向量数据库 + 可选图 | 时序知识图谱 + 向量 | 数据库 + 归档存储 | **Server 文件存储 + SDK 本地缓存** |
| 部署依赖 | Pinecone/Qdrant 等 | 图数据库 + 向量库 | PostgreSQL | **Server 端无数据库依赖** |
| 记忆模型 | 扁平向量 / 图 | 时序图谱 | OS 式内存块 | **分层目录 + 仿人类记忆** |
| 检索方式 | 向量相似度 | 图遍历 + 向量 | 内存块 + 搜索 | **本地层级定位 + LLM 判断** |
| LLM 调用 | 服务端 | 服务端 | 服务端 Agent | **客户端（用户自己的 LLM Key）** |
| 自动提取 | 是 | 是 | Agent 自主 | **是（SDK 端 LLM 驱动）** |
| 记忆更新/丢弃 | 有限 | 时序失效 | 自编辑 | **主动更新 + 冲突检测 + 衰减丢弃** |
| 跨设备同步 | 云端 | 云端 | 需自建 | **API Key 自动同步** |
| 离线支持 | 否 | 否 | 是 | **是（本地缓存 + 后台同步）** |
| 运行时延迟 | 有（网络） | 有（网络） | 低 | **零（全部本地）** |

### 核心差异化优势

1. **远程存储 + 本地运行时** — Git 式架构，Server 存储 + SDK 本地操作，兼顾同步和性能
2. **零运行时延迟** — 记忆检索和提取全部在本地完成，不走网络
3. **一个 Key 走天下** — 切换设备/项目，init 即恢复，记忆跟人走
4. **LLM 自由** — 用户用自己的 LLM Key，Server 无 LLM 成本
5. **仿生记忆架构** — 参考人类记忆的分层、衰减、联想、纠错机制
6. **离线友好** — 断网用本地缓存，联网自动同步

## 目标用户

### 主要用户：LLM 应用开发者

- 在构建聊天机器人、AI 助手、Agent 系统
- 需要持久记忆能力但不想引入重型数据库
- 偏好 TypeScript/JavaScript 技术栈
- 重视数据隐私和本地化存储

### 次要用户：AI 爱好者和独立开发者

- 个人项目中需要简单的记忆能力
- 希望快速集成，不想处理复杂的基础设施

## 核心用户场景

### 场景 1：个人 AI 助手的长期记忆

开发者构建了一个个人 AI 助手，需要记住用户的偏好、习惯和历史对话要点。

```
用户："我对花生过敏，帮我推荐餐厅"
（3 天后）
用户："帮我点外卖"
→ AI 自动召回花生过敏记忆，避免推荐含花生的食物
```

### 场景 2：客服机器人的上下文延续

客户多次咨询同一问题，机器人能记住之前的沟通记录和解决方案。

```
用户："我上次反馈的网络问题"
→ AI 召回之前的工单记录、处理进度、用户情绪
```

### 场景 3：AI 编程助手的项目记忆

类似 Claude Code 的场景 — 助手需要记住项目结构、设计决策、用户偏好。

```
开发者："用之前我们讨论的方案来实现"
→ AI 召回之前的技术讨论、架构决策、代码风格偏好
```

### 场景 4：记忆的自动纠错

用户纠正了之前的信息，系统自动更新记忆。

```
用户："我搬家了，新地址是..."
→ AI 检测到地址冲突，更新长期记忆，旧地址归档
```

## 系统架构设计

### SDK + Server 架构

```
┌─ SDK 初始化 ──────────────────────────────────────────────────┐
│  1. SDK.init(apiKey) → Server 鉴权                            │
│  2. 首次：Server 返回全量记忆数据                               │
│     后续：Server 返回增量变更（基于 last_sync_at）              │
│  3. SDK 写入本地缓存（内存 + 可选磁盘缓存）                    │
│  4. 构建本地索引，就绪                                         │
└───────────────────────────────────────────────────────────────┘

┌─ 运行时（全部本地，零网络延迟） ──────────────────────────────┐
│  用户对话 → SDK 本地检索记忆（查本地索引 + 读本地缓存）        │
│          → 注入 prompt context                                │
│          → 客户端调用 LLM（用户自己的 Key）→ 响应              │
│          → SDK 本地提取新记忆（客户端 LLM）                    │
│          → 写入本地缓存                                       │
│          → 后台异步同步到 Server（不阻塞对话）                 │
└───────────────────────────────────────────────────────────────┘

┌─ Server 职责 ─────────────────────────────────────────────────┐
│  - 鉴权：API Key → 用户数据隔离                               │
│  - 存储：持久化记忆文件（分层目录结构）                        │
│  - 同步：接收 SDK 上传的新/更新/删除记忆                      │
│  - 分发：SDK 初始化时返回全量或增量记忆数据                    │
│  - 冲突处理：多设备同步时的版本冲突合并                        │
└───────────────────────────────────────────────────────────────┘
```

### 同步机制

**初始化同步：**
- 首次连接：全量加载
- 后续连接：增量同步（仅拉取 `last_sync_at` 之后的变更）
- 大量记忆时：索引优先加载，记忆内容按需懒加载

**运行时同步：**
- SDK 本地变更后，异步推送到 Server
- 不阻塞任何用户操作
- 断网时变更暂存本地队列，联网后批量同步

**冲突处理（多设备同时修改）：**
- 基于 `version` 字段检测冲突
- 默认策略：last-write-wins
- 可选策略：冲突标记，由 LLM 合并

### 记忆架构设计

### 仿人类记忆分层模型

参考认知科学中的记忆分类，结合 A-MEM（Zettelkasten 式笔记关联）和 MemOS（OS 式资源管理）的设计理念：

```
memory-root/
├── working/              # 工作记忆（当前会话，临时）
│   └── session-{id}.json
│
├── short-term/           # 短期记忆（近期提取，待整合）
│   └── {date}/
│       └── {memory-id}.json
│
├── long-term/            # 长期记忆（已确认的稳定知识）
│   ├── facts/            #   事实记忆（偏好、个人信息、确定性知识）
│   ├── episodes/         #   情景记忆（重要事件、对话片段）
│   ├── patterns/         #   模式记忆（行为习惯、工作流程、操作偏好）
│   └── relations/        #   关系记忆（实体间关联：人物、概念、因果）
│
├── archive/              # 归档记忆（已衰减/被替代，但未删除）
│   └── {memory-id}.json
│
└── index/                # 索引系统
    ├── entity-index.json  #   实体索引（人名、地名、概念 → 记忆ID列表）
    ├── topic-index.json   #   主题索引（标签 → 记忆ID列表）
    ├── timeline.json      #   时间线索引（时间 → 记忆ID列表）
    └── graph.json         #   关系图索引（记忆ID → 关联记忆ID列表）
```

### 记忆分层说明

| 层级 | 类比 | 生命周期 | 容量 | 访问速度 |
|------|------|----------|------|----------|
| working | CPU 寄存器 / 人类工作记忆 | 当前会话 | 小（受 context window 限制） | 即时（直接注入 prompt） |
| short-term | RAM / 人类短期记忆 | 数小时到数天 | 中 | 快（直接文件读取） |
| long-term | SSD / 人类长期记忆 | 永久（除非衰减） | 大 | 需要索引检索 |
| archive | 冷存储 / 人类潜意识记忆 | 永久 | 无限 | 慢（深度检索时才触及） |

### 记忆单元结构

每条记忆是一个独立的 JSON 文件：

```json
{
  "id": "mem_a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "type": "fact",
  "content": "用户对花生过敏",
  "summary": "食物过敏 - 花生",
  "source": {
    "session_id": "sess_abc123",
    "timestamp": "2026-03-08T14:30:00Z",
    "context_snippet": "用户提到：我对花生过敏"
  },
  "metadata": {
    "entities": ["用户", "花生", "过敏"],
    "topics": ["health", "food", "allergy"],
    "confidence": 0.95,
    "access_count": 3,
    "last_accessed": "2026-03-10T09:00:00Z",
    "decay_score": 0.9
  },
  "links": ["mem_20260308_002", "mem_20260310_005"],
  "created_at": "2026-03-08T14:30:00Z",
  "updated_at": "2026-03-08T14:30:00Z",
  "version": 1,
  "status": "active"
}
```

### 关键字段说明

| 字段 | 用途 |
|------|------|
| `type` | 记忆类型：fact / episode / pattern / relation |
| `content` | 记忆的完整内容 |
| `summary` | 一句话摘要，用于索引和快速扫描 |
| `source` | 记忆来源追溯（哪次会话、什么时候、原文片段） |
| `entities` | 提取的实体，用于实体索引 |
| `topics` | 主题标签，用于主题索引 |
| `confidence` | 置信度（0-1），低置信度记忆优先被衰减 |
| `access_count` | 被检索次数，影响衰减计算 |
| `decay_score` | 衰减分数（0-1），随时间和不访问降低 |
| `links` | 关联的其他记忆 ID |
| `version` | 版本号，记忆更新时递增 |
| `status` | active / archived / deprecated |

## 核心功能设计

### 功能 1：自动记忆提取（Memory Extraction）

每轮对话后，SDK 自动调用 LLM 分析对话内容，提取值得记住的信息。

**提取流程：**

```
对话内容 → LLM 分析（提取 prompt）→ 候选记忆列表
         → 冲突检测（与已有记忆对比）
         → 写入 working/ 或 short-term/
         → 更新索引
```

**提取策略：**
- 事实性信息（偏好、状态、属性）→ `facts/`
- 重要事件或决策 → `episodes/`
- 重复出现的行为模式 → `patterns/`
- 实体间新发现的关系 → `relations/`

**冲突检测：**
- 当新记忆与已有记忆矛盾时（如地址变更），LLM 判断是"更新"还是"新增"
- 旧记忆标记为 `deprecated`，移入 `archive/`
- 新记忆继承旧记忆的 `links`

### 功能 2：记忆检索与关联（Memory Retrieval）

在新对话开始时或对话过程中，检索相关记忆并注入 context。

**检索流程：**

```
用户输入 → LLM 解析意图/实体/主题
         → 查 index/ 定位候选记忆范围
         → 读取候选记忆文件
         → LLM 评分排序（相关性）
         → Top-K 记忆注入 prompt context
```

**多维度检索：**
1. **实体匹配** — 输入中提到的人名、地名、概念，匹配 entity-index
2. **主题匹配** — 输入的主题领域，匹配 topic-index
3. **时间关联** — 近期记忆优先（时间衰减加权）
4. **关系图遍历** — 从直接匹配的记忆出发，沿 links 找间接相关记忆
5. **LLM 最终裁决** — 将候选记忆交给 LLM 判断真正的相关性

### 功能 3：记忆整合（Memory Consolidation）

定期或按触发条件将短期记忆整合为长期记忆。参考人类睡眠时的记忆整合过程。

**整合策略：**
- **时间触发** — short-term 记忆超过设定时间（如 24 小时）
- **数量触发** — short-term 记忆数量超过阈值
- **显式触发** — 开发者调用 `memory.consolidate()`

**整合过程：**
1. LLM 审查 short-term 中的记忆
2. 合并重复/相似的记忆
3. 提炼出稳定的事实和模式
4. 建立记忆间的关联（更新 links 和 graph.json）
5. 写入 long-term 对应子目录
6. 清理 short-term

### 功能 4：记忆衰减与丢弃（Memory Decay）

模拟人类遗忘曲线，自动降低不重要记忆的权重。

**衰减公式：**
```
decay_score = base_importance × recency_factor × access_factor

recency_factor = e^(-λ × days_since_last_access)
access_factor = log(1 + access_count) / log(1 + max_access_count)
```

**丢弃规则：**
- `decay_score < 0.1` → 移入 archive/
- `archive/ 中超过 90 天未访问` → 可选删除（需开发者配置）
- `status == deprecated` 且有新版本 → 保留在 archive 用于审计追溯

### 功能 5：记忆更新与纠错（Memory Update）

当检测到新信息与已有记忆冲突时，自动处理。

**冲突处理流程：**
1. 新记忆提取时，LLM 对比同实体/同主题的已有记忆
2. 判断类型：补充 / 更新 / 矛盾
3. **补充** → 新增记忆，建立 link
4. **更新** → 旧记忆 version+1，内容替换，旧版存入 archive
5. **矛盾** → LLM 判断哪个更可信，低置信度的标记 deprecated

## SDK 接口设计

### 初始化

```typescript
import { InkessMemory } from '@inkess/memory'
import { extraction } from '@inkess/plugin-extraction'
import { retrieval } from '@inkess/plugin-retrieval'
import { conflict } from '@inkess/plugin-conflict'

const memory = new InkessMemory({
  // Server 连接（远程存储 + 同步）
  server: {
    apiKey: process.env.INKESS_MEMORY_KEY,  // 唯一标识，记忆跟着 Key 走
    endpoint: 'https://api.inkess.com',      // 可选，默认官方服务
  },

  // LLM 配置（客户端调用，用户自己的 Key）
  llm: {
    provider: 'anthropic',  // 'openai' | 'anthropic' | 'custom'
    model: 'claude-sonnet-4-6',
    apiKey: process.env.ANTHROPIC_API_KEY,
  },

  // 本地缓存配置
  cache: {
    diskPath: './.inkess-cache',  // 可选，本地磁盘缓存路径（支持离线）
    maxMemoryItems: 1000,         // 内存中保留的最大记忆数
  },

  // 插件（按需选择记忆能力）
  plugins: [
    extraction(),                  // 自动记忆提取
    retrieval({ maxResults: 10 }), // 记忆检索
    conflict(),                    // 冲突检测与纠错
  ],

  // 记忆行为配置
  options: {
    autoExtract: true,         // 自动提取记忆
    consolidationInterval: 24,  // 整合周期（小时）
    decayEnabled: true,         // 启用衰减
    maxWorkingMemory: 20,       // 工作记忆上限
    maxRetrievalResults: 10,    // 单次检索最大返回数
    syncInterval: 30,           // 同步间隔（秒），0 = 实时
  }
})

// 初始化：鉴权 + 从 Server 拉取记忆到本地
await memory.init()
```

### 核心 API

```typescript
// === 记忆提取 ===
// 自动模式：处理对话后自动提取
await memory.process(messages: Message[])

// 手动模式：显式存储一条记忆
await memory.save({
  content: "用户偏好深色模式",
  type: "fact",
  topics: ["preference", "ui"],
})

// === 记忆检索 ===
// 基于输入检索相关记忆
const memories = await memory.retrieve(query: string, options?: {
  limit?: number,
  types?: MemoryType[],
  minConfidence?: number,
  includeArchived?: boolean,
})

// === 记忆管理 ===
// 触发整合
await memory.consolidate()

// 触发衰减计算
await memory.decay()

// 获取记忆统计
const stats = await memory.stats()

// 删除特定记忆
await memory.delete(memoryId: string)

// 更新记忆
await memory.update(memoryId: string, updates: Partial<Memory>)

// === 同步控制 ===
// 手动触发同步（一般不需要，SDK 自动处理）
await memory.sync()

// 获取同步状态
const syncStatus = await memory.syncStatus()
// { lastSyncAt, pendingChanges, isOnline }

// === 中间件模式（拦截 LLM 调用） ===
// 自动在请求前注入记忆，在响应后提取记忆
const enhancedLLM = memory.wrap(llmClient)

// === 生命周期 ===
// 优雅关闭（确保待同步数据上传完成）
await memory.close()
```

### 宿主环境适配

```typescript
// === MCP Server 模式 ===
// 将 Inkess Memory 暴露为 MCP 工具，供 Claude Desktop 等 MCP 客户端调用
import { InkessMemoryMCP } from '@inkess/memory/mcp'
const server = new InkessMemoryMCP({
  apiKey: process.env.INKESS_MEMORY_KEY,
  llm: { provider: 'anthropic', apiKey: process.env.ANTHROPIC_API_KEY },
})
server.start()
// MCP 客户端可调用: memory_retrieve, memory_save, memory_process 等工具

// === LangChain 集成 ===
import { InkessMemoryLangChain } from '@inkess/memory/langchain'
const langchainMemory = new InkessMemoryLangChain(memory)

// === Express 中间件 ===
import { memoryMiddleware } from '@inkess/memory/express'
app.use('/chat', memoryMiddleware(memory))
```

## 支持平台

- **SDK 运行环境：** Node.js 18+
- **包管理：** npm / pnpm / yarn / bun
- **LLM Provider：** OpenAI、Anthropic、兼容 OpenAI API 格式的任意 provider
- **宿主框架：** MCP、LangChain、LlamaIndex、独立使用
- **操作系统：** macOS / Windows / Linux
- **Server：** 支持 Cloudflare Workers / Vercel / 自部署

## Server API 设计

### 鉴权

所有请求通过 `Authorization: Bearer <API_KEY>` 鉴权，API Key 映射到用户的独立记忆空间。

### REST API

```
POST   /api/v1/sync/pull     # 拉取记忆（全量或增量，基于 since 参数）
POST   /api/v1/sync/push     # 推送本地变更（批量上传新增/更新/删除）
GET    /api/v1/stats          # 获取记忆统计
POST   /api/v1/keys           # 创建新 API Key
DELETE /api/v1/keys/:id       # 删除 API Key
```

### 数据传输格式

```typescript
// Pull Request
{ since?: string }  // ISO timestamp，为空则全量

// Pull Response
{
  memories: Memory[],       // 新增或更新的记忆
  deleted: string[],        // 已删除的记忆 ID
  indexes: IndexData,       // 索引数据
  sync_token: string,       // 下次增量同步用
}

// Push Request
{
  created: Memory[],        // 新增记忆
  updated: Memory[],        // 更新记忆
  deleted: string[],        // 删除的记忆 ID
  indexes: IndexData,       // 更新后的索引
  sync_token: string,       // 上次 pull 获得的 token
}
```

## 非功能需求

### 性能
- 记忆检索响应 < 50ms（本地缓存操作，零网络延迟）
- 记忆提取不阻塞主对话流程（异步处理）
- SDK 初始化（增量同步）< 1s（1000 条记忆以内）
- Server 同步推送 < 200ms

### 隐私与安全
- Server 端按 API Key 严格隔离用户数据
- 传输层 HTTPS 加密
- 记忆文件可选加密存储
- LLM 调用在客户端完成，Server 不接触对话内容

### 可观测性
- 提供记忆操作日志
- 提供记忆统计面板数据（stats API）
- 支持 debug 模式查看检索过程

## MVP 范围

### Phase 1 - MVP（SDK + Server + MCP）
- [ ] Server：鉴权（API Key）、记忆存储、同步 API（pull/push）
- [ ] SDK：init（鉴权 + 拉取记忆）、本地缓存、后台同步
- [ ] SDK：基础记忆提取（facts 类型，LLM 驱动）
- [ ] SDK：基础记忆检索（实体 + 主题索引，本地检索）
- [ ] SDK：核心 API（init / process / save / retrieve / close）
- [ ] MCP Server 适配（memory_retrieve / memory_save / memory_process 工具）
- [ ] 单 LLM provider 支持（OpenAI 或 Anthropic）
- [ ] API Key 管理

### Phase 2 - 增强记忆能力
- [ ] 全部记忆类型支持（episodes / patterns / relations）
- [ ] 关系图检索（links 遍历）
- [ ] 记忆衰减机制
- [ ] 记忆冲突检测与自动更新
- [ ] 多 LLM provider 支持
- [ ] 增量同步优化（懒加载）

### Phase 3 - 生态集成
- [ ] LangChain / LlamaIndex 集成
- [ ] 中间件模式（wrap）
- [ ] 记忆加密存储
- [ ] 多设备冲突合并（LLM 辅助）

### Phase 4 - 高级能力
- [ ] 记忆整合（consolidation，短期 → 长期）
- [ ] 记忆可视化工具（Web Dashboard）
- [ ] 多用户隔离（团队共享记忆）
- [ ] 记忆导入导出
