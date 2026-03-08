# Inkess Memory - 迭代计划与进度跟踪

## Phase 0: 头脑风暴
**状态：** 已完成
**产出：**
- 确定产品方向：LLM 记忆管理 SDK + Server
- 确定核心理念：仿人类记忆系统，超越人类记忆
- 确定架构：SDK（本地运行时）+ Server（远程存储同步）
- 确定插件化设计：记忆智能能力全部插件化
- 竞品分析：Mem0 / Zep / Letta 对比

## Phase 1: 产品设计文档
**状态：** 已完成
**产出：**
- `docs/product-design.md` — 产品定位、竞品分析、用户场景、记忆架构、SDK 接口、Server API、MVP 规划

## Phase 2: 技术架构文档
**状态：** 已完成
**产出：**
- `docs/tech-architecture.md` — 技术栈选型、项目结构、模块架构、插件系统、数据流、存储设计、安全设计

## Phase 3: 视觉标准确认
**状态：** 已完成
**产出：**
- `docs/visual-standard.md` — 与 inkess-platform Knowledge 模块对齐的墨韵设计语言
- `docs/visual-prototype.html` — 视觉原型预览（墨色 + 琥珀金 + 宣纸白）

## Phase 4: 品牌定义
**状态：** 已完成
**目标：**
- [x] 产品名称确认：Inkess Memory
- [x] Slogan 确定："Memory that thinks like you do." / "像人一样思考的记忆系统。"
- [x] 应用 ICON 设计 — 水墨涟漪（琥珀底 + 墨滴落水 + 涟漪扩散）
- [x] Landing Page（`home/index.html`）— 中英文双语、暗色模式、响应式、墨韵设计语言

## Phase 5: MVP 开发 — SDK + Server + MCP
**状态：** 基本完成（Cloudflare 部署待做）
**目标：** 完成核心可用产品

### 5.1 项目初始化
- [x] Monorepo 初始化（pnpm workspace）
- [x] 共享 TypeScript 配置
- [x] packages/core 基础类型和工具
- [x] packages/sdk 基础骨架
- [x] packages/server 基础骨架
- [x] packages/mcp 基础骨架
- [x] packages/plugins/* 基础骨架

### 5.2 Core 包
- [x] Memory 类型定义（Memory, MemoryType, IndexData）
- [x] MemoryPlugin 接口定义
- [x] PluginContext 类型定义
- [x] 常量定义（默认配置、分层名称）
- [x] 记忆 ID 生成工具（crypto.randomUUID）
- [x] SyncPayload 等同步相关类型

### 5.3 Server 开发
- [x] Hono 应用搭建
- [x] API Key 鉴权中间件
- [x] 存储抽象接口
- [x] 本地文件系统存储实现（开发用）
- [ ] Cloudflare R2 存储实现
- [ ] Cloudflare KV 索引实现
- [x] POST /api/v1/sync/pull
- [x] POST /api/v1/sync/push（含输入校验、批量限制、Memory ID 格式校验）
- [x] GET /api/v1/stats
- [x] POST /api/v1/keys（占位）
- [x] 限流中间件
- [ ] Cloudflare Workers 部署配置

### 5.4 SDK 开发
- [x] InkessMemory 主类（核心引擎）
- [x] Plugin Manager（插件注册、生命周期、钩子调度、错误隔离）
- [x] 内存缓存（MemoryCache，含自动索引维护、衰减驱逐）
- [x] 磁盘缓存（DiskCache）
- [x] 同步引擎（SyncEngine）
- [x] 离线变更队列（SyncQueue，含智能去重）
- [x] LLM Provider 抽象接口
- [x] Anthropic Provider 实现（动态 import + tool_use 结构化输出）
- [x] OpenAI Provider 实现（动态 import + json_schema）
- [x] Custom Provider 实现（原生 fetch，兼容 OpenAI API 格式）
- [x] init() / close() 生命周期
- [x] process() / save() / retrieve() 核心 API
- [x] sync() / syncStatus() 同步 API
- [x] stats() / delete() / update() 管理 API

### 5.5 官方插件开发
- [x] @inkess/plugin-extraction（LLM 驱动记忆提取，含置信度过滤）
- [x] @inkess/plugin-retrieval（索引查询 + LLM 评分检索，含 access 元数据更新）
- [x] @inkess/plugin-conflict（冲突检测：supplement / update / contradiction 分类）

### 5.6 MCP Server
- [x] MCP Server 基础搭建（@modelcontextprotocol/sdk）
- [x] memory_retrieve 工具
- [x] memory_save 工具
- [x] memory_process 工具
- [x] memory_stats 工具
- [x] Claude Desktop 配置示例

### 5.7 测试
- [x] Core 单元测试（`core/utils.test.ts` — 9 tests）
- [x] SDK 单元测试
  - `sdk/cache/memory-cache.test.ts` — 17 tests
  - `sdk/cache/disk-cache.test.ts` — 7 tests
  - `sdk/sync/sync-queue.test.ts` — 11 tests
  - `sdk/plugin/plugin-manager.test.ts` — 13 tests
  - `sdk/llm/index.test.ts` — 7 tests
  - `sdk/client.test.ts` — 36 tests（全部公共 API 覆盖）
- [x] 插件单元测试（extraction 7 + retrieval 7 + retrieval/index-store 17 + conflict 4 + decay 6 + consolidation 5 = 46 tests）
- [x] Server API 测试（`server/routes/sync.test.ts` — 19 tests，含版本冲突检测、auth 边界、输入校验）
- [x] SDK + Server 集成测试（`tests/integration.test.ts` — 8 tests）
- **总计：15 个测试文件，173 个测试用例**

### 5.8 代码审查修复（已完成）
- [x] C1: process() 提取管道修复（正确调用 extraction 插件）
- [x] C2: 记忆 ID 改用 crypto.randomUUID() 消除碰撞风险
- [x] C3: Server push 端点添加输入校验（ID格式、类型、批量限制）
- [x] I2: 缓存驱逐排序修正（低 decay_score 优先驱逐）
- [x] I6: 移除 SDK 侧 access_count 双重递增
- [x] I8: 本地存储使用 dirname() 替代字符串切割（Windows 兼容）

## Phase 6: 增强记忆能力
**状态：** 已完成（核心能力）
**目标：**
- [x] @inkess/plugin-decay（衰减插件 — 遗忘曲线 + 定时任务 + 自动归档）
- [x] @inkess/plugin-consolidation（整合插件 — LLM 驱动短期→长期提升）
- [x] 关系图检索（memory_graph MCP 工具，支持多跳遍历）
- [x] MCP 工具（memory_decay, memory_consolidate, memory_graph）
- [x] 全部记忆类型支持（episodes / patterns / relations — 已在 core 类型中支持）
- [ ] 多 LLM provider 支持（已有 Anthropic / OpenAI / Custom，待扩展更多）
- [ ] 增量同步优化

## Phase 7: 生态与高级能力
**状态：** 部分完成
**目标：**
- [x] 中间件模式（wrap）— memory.wrap(llmCall) 自动注入记忆 + 提取
- [x] 记忆导入导出 — export() / importData() + memory_export MCP 工具
- [ ] LangChain / LlamaIndex 集成
- [ ] 记忆加密存储
- [ ] 记忆可视化 Dashboard
- [ ] 多用户隔离
