# Inkess Memory

一个面向 LLM 应用开发者的插件化记忆管理 SDK。远程存储 + 本地运行时架构，零延迟检索。

## 核心特性

- **仿人类记忆系统** — 分层架构：工作记忆 → 短期记忆 → 长期记忆 → 归档
- **插件化能力** — 记忆提取、检索、冲突检测、衰减、整合全部插件化，按需组合
- **零运行时延迟** — 远程存储，本地缓存，检索不走网络
- **一个 Key 走天下** — 切换设备、切换项目，记忆跟着你
- **多 LLM 支持** — Anthropic、OpenAI、兼容 OpenAI API 的任意 provider
- **多宿主环境** — MCP、LangChain、LlamaIndex、独立使用

## 快速开始

### 1. 安装

```bash
npm install @inkess/memory @inkess/plugin-extraction @inkess/plugin-retrieval
```

### 2. 初始化

```typescript
import { InkessMemory } from '@inkess/memory'
import { extraction } from '@inkess/plugin-extraction'
import { retrieval } from '@inkess/plugin-retrieval'

const memory = new InkessMemory({
  // Server 连接（远程存储 + 同步）
  server: {
    apiKey: process.env.INKESS_MEMORY_KEY,  // 从 https://inkess.com 获取
  },

  // LLM 配置（客户端调用，用户自己的 Key）
  llm: {
    provider: 'anthropic',
    model: 'claude-sonnet-4-6',
    apiKey: process.env.ANTHROPIC_API_KEY,
  },

  // 插件（按需选择记忆能力）
  plugins: [
    extraction(),                  // 自动记忆提取
    retrieval({ maxResults: 10 }), // 记忆检索
  ],
})

// 初始化：从 Server 拉取记忆到本地
await memory.init()
```

### 3. 使用

```typescript
// 自动提取记忆
const messages = [
  { role: 'user', content: '我对花生过敏' },
  { role: 'assistant', content: '好的，我记住了您对花生过敏' },
]
await memory.process(messages)

// 检索相关记忆
const memories = await memory.retrieve('帮我推荐餐厅')
// → 返回 [{ content: '用户对花生过敏', type: 'fact', ... }]

// 手动保存记忆
await memory.save({
  content: '用户偏好深色模式',
  type: 'fact',
  topics: ['preference', 'ui'],
})

// 查看统计
const stats = await memory.stats()
console.log(stats)
// → { total: 42, byType: { fact: 20, episode: 15, ... }, byLayer: { ... } }
```

## MCP Server 模式

将 Inkess Memory 暴露为 MCP 工具，供 Claude Desktop 等 MCP 客户端调用。

### 安装

```bash
npm install -g @inkess/memory-mcp
```

### 配置 Claude Desktop

编辑 `~/Library/Application Support/Claude/claude_desktop_config.json`：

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

重启 Claude Desktop，即可使用 `memory_retrieve`、`memory_save`、`memory_process` 等工具。

## 插件系统

Inkess Memory 的核心引擎只负责缓存、同步、插件生命周期管理。所有记忆智能能力都由插件实现。

### 官方插件

| 插件 | 包名 | 功能 |
|------|------|------|
| **Extraction** | `@inkess/plugin-extraction` | LLM 驱动的自动记忆提取 |
| **Retrieval** | `@inkess/plugin-retrieval` | 索引查询 + LLM 评分的记忆检索 |
| **Conflict** | `@inkess/plugin-conflict` | 记忆冲突检测与自动纠错 |
| **Decay** | `@inkess/plugin-decay` | 遗忘曲线衰减计算（Phase 6） |
| **Consolidation** | `@inkess/plugin-consolidation` | 短期记忆整合为长期记忆（Phase 6） |

### 自定义插件

```typescript
import { MemoryPlugin } from '@inkess/memory-core'

const myPlugin = (): MemoryPlugin => ({
  name: 'my-plugin',
  version: '1.0.0',

  async onAfterExtract(memories, ctx) {
    // 过滤敏感信息
    return memories.filter(m => !containsSensitive(m.content))
  },

  async onBeforeSave(memory, ctx) {
    // 脱敏处理
    memory.content = maskSensitiveData(memory.content)
    return memory
  },
})

const memory = new InkessMemory({
  server: { apiKey: '...' },
  llm: { provider: 'anthropic', apiKey: '...' },
  plugins: [
    extraction(),
    myPlugin(),   // 自定义插件
    retrieval(),
  ],
})
```

## 架构

```
┌─ SDK 初始化 ──────────────────────────────────────────────────┐
│  1. SDK.init(apiKey) → Server 鉴权                            │
│  2. Server 返回全量或增量记忆数据                               │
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
```

## 记忆分层

| 层级 | 生命周期 | 容量 | 访问速度 |
|------|----------|------|----------|
| **working** | 当前会话 | 小（受 context window 限制） | 即时（直接注入 prompt） |
| **short-term** | 数小时到数天 | 中 | 快（直接文件读取） |
| **long-term** | 永久（除非衰减） | 大 | 需要索引检索 |
| **archive** | 永久 | 无限 | 慢（深度检索时才触及） |

## 记忆类型

- **fact** — 事实记忆（偏好、个人信息、确定性知识）
- **episode** — 情景记忆（重要事件、对话片段）
- **pattern** — 模式记忆（行为习惯、工作流程、操作偏好）
- **relation** — 关系记忆（实体间关联：人物、概念、因果）

## 开发

```bash
cd code
pnpm install            # 安装依赖
pnpm build              # 构建全部包
pnpm dev                # 开发模式（watch all）
pnpm test               # 运行测试

# 单独构建某个包
pnpm --filter @inkess/memory build
pnpm --filter @inkess/memory-server build
pnpm --filter @inkess/memory-mcp build

# 启动本地开发服务器（端口 3456）
pnpm --filter @inkess/memory-server dev
```

## 文档

- [产品设计文档](./docs/product-design.md) — 产品定位、竞品分析、用户场景、记忆架构
- [技术架构文档](./docs/tech-architecture.md) — 技术栈、模块架构、插件系统、数据流
- [视觉标准](./docs/visual-standard.md) — 设计系统、色彩、字体、组件规范
- [项目进度](./docs/project-progress.md) — 迭代计划与进度跟踪

## 许可证

MIT

## 联系方式

- 官网：https://inkess.com
- 仓库：https://gitee.com/inkess/inkess-memory
- 问题反馈：https://gitee.com/inkess/inkess-memory/issues
