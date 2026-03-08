# Inkess Memory - 视觉交互设计标准

> 与 inkess-platform Knowledge 模块保持一致的"墨韵"设计语言。
> 应用于：官网（Landing Page）、文档站、Dashboard（未来）。

## 品牌色彩系统

### 品牌三色

| 名称 | 色值 | 用途 |
|------|------|------|
| Ink（墨色） | `#1A1A2E` | 主色调，标题、按钮背景、深色文字 |
| Amber（琥珀金） | `#C4A35A` | 品牌焦点色，链接、Focus Ring、CTA 强调 |
| Paper（宣纸白） | `#FAF8F5` | 页面背景，温暖的微黄白 |

### 功能色

| 名称 | 色值 | 用途 |
|------|------|------|
| Destructive | `#C53030` | 错误、删除操作（朱砂红） |
| Success | `#2F855A` | 成功状态、同步完成 |
| Warning | `#B8953E` | 警告、衰减中的记忆（深琥珀） |

### Light Mode

| Token | 色值 | 用途 |
|-------|------|------|
| `--background` | `#FAF8F5` | 页面背景 |
| `--foreground` | `#2D2D2D` | 正文文字 |
| `--primary` | `#1A1A2E` | 主色（墨色） |
| `--primary-foreground` | `#FFFFFF` | 主色上的文字 |
| `--secondary` | `#F5F3EF` | 次要背景 |
| `--secondary-foreground` | `#2D2D2D` | 次要背景上的文字 |
| `--muted` | `#F5F3EF` | 弱化背景 |
| `--muted-foreground` | `#8C8C8C` | 辅助文字 |
| `--accent` | `rgba(196, 163, 90, 0.12)` | 悬浮态（琥珀半透明） |
| `--accent-foreground` | `#1A1A2E` | 悬浮态文字 |
| `--destructive` | `#C53030` | 破坏性操作 |
| `--border` | `#E8E4DE` | 边框 |
| `--input` | `#E8E4DE` | 输入框边框 |
| `--ring` | `#C4A35A` | Focus Ring（琥珀金） |
| `--card` | `#FFFFFF` | 卡片背景 |
| `--card-foreground` | `#2D2D2D` | 卡片文字 |
| `--amber` | `#C4A35A` | 琥珀金 |

### Dark Mode

| Token | 色值 | 用途 |
|-------|------|------|
| `--background` | `#1A1A2E` | 页面背景（墨色） |
| `--foreground` | `#F0EDE8` | 正文文字 |
| `--primary` | `#F0EDE8` | 主色（亮色反转） |
| `--primary-foreground` | `#1A1A2E` | 主色上的文字 |
| `--secondary` | `#2A2A45` | 次要背景 |
| `--secondary-foreground` | `#E0DDD6` | 次要文字 |
| `--muted` | `#2A2A45` | 弱化背景 |
| `--muted-foreground` | `#8C8C8C` | 辅助文字 |
| `--accent` | `rgba(196, 163, 90, 0.15)` | 悬浮态 |
| `--accent-foreground` | `#F0EDE8` | 悬浮态文字 |
| `--destructive` | `#E53E3E` | 破坏性操作（暗色模式更亮） |
| `--border` | `#3A3A55` | 边框 |
| `--input` | `#3A3A55` | 输入框边框 |
| `--ring` | `#C4A35A` | Focus Ring（不变） |
| `--card` | `#252540` | 卡片背景 |
| `--card-foreground` | `#F0EDE8` | 卡片文字 |

## 字体系统

### 字体族

```css
/* UI 正文 */
--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;

/* 品牌标题 */
--font-serif: 'Playfair Display', Georgia, serif;

/* 中文衬线 */
--font-serif-cn: 'Noto Serif SC', serif;

/* 中文无衬线 */
--font-sans-cn: 'Noto Sans SC', sans-serif;

/* 代码 */
--font-mono: 'Geist Mono', 'Consolas', monospace;
```

使用 `@fontsource` 系列加载，不依赖外部 CDN。

### 字号

| Token | Size | Line Height | 用途 |
|-------|------|-------------|------|
| `--text-xs` | 12px | 16px | 时间戳、徽章 |
| `--text-sm` | 14px | 20px | 辅助文字、表单标签 |
| `--text-base` | 16px | 24px | 正文 |
| `--text-lg` | 18px | 28px | 阅读文字 |
| `--text-xl` | 20px | 28px | 小标题 |
| `--text-2xl` | 24px | 32px | 段落标题 |
| `--text-3xl` | 30px | 36px | 页面标题 |
| `--text-4xl` | 36px | 40px | 大标题 |

### 字重

| Token | Weight | 用途 |
|-------|--------|------|
| `--font-normal` | 400 | 正文 |
| `--font-medium` | 500 | 强调、导航、价格 |
| `--font-semibold` | 600 | 标题 |
| `--font-bold` | 700 | Hero 标题 |

## 间距系统

基于 4px 网格：

| Token | Value | 用途 |
|-------|-------|------|
| `--space-1` | 4px | 最小间距 |
| `--space-2` | 8px | 内联元素间距 |
| `--space-3` | 12px | 紧凑内间距 |
| `--space-4` | 16px | 默认内间距 |
| `--space-5` | 20px | 列表项间距 |
| `--space-6` | 24px | 卡片内间距、页面 gutter |
| `--space-8` | 32px | 区块间距 |
| `--space-10` | 40px | 大区块间距 |
| `--space-12` | 48px | section 间距 |
| `--space-16` | 64px | 大 section 间距 |
| `--space-20` | 80px | 页面顶部 section 间距 |

### 语义间距

| Token | Value | 用途 |
|-------|-------|------|
| `--page-gutter` | 24px | 页面侧边距 |
| `--section-gap` | 48px | section 之间间距 |
| `--card-padding` | 24px | 卡片内间距 |
| `--stack-gap` | 16px | 默认垂直堆叠间距 |
| `--inline-gap` | 8px | 水平元素间距 |

## 圆角

| Token | Value | 用途 |
|-------|-------|------|
| `--radius-sm` | 4px | 小元素（徽章、标签） |
| `--radius-md` | 6px | 按钮、输入框 |
| `--radius-lg` | 8px | 卡片（默认） |
| `--radius-xl` | 12px | 大卡片 |
| `--radius-2xl` | 16px | 对话框 |
| `--radius-full` | 9999px | 圆形元素 |

## 阴影

与 inkess-platform Knowledge 模块一致，使用墨色暖阴影：

| Token | Value | 用途 |
|-------|-------|------|
| `--shadow` | `0 2px 8px rgba(26, 26, 46, 0.08)` | 默认卡片 |
| `--shadow-lg` | `0 8px 24px rgba(26, 26, 46, 0.12)` | 悬浮态卡片 |
| `--shadow-xl` | `0 16px 48px rgba(26, 26, 46, 0.16)` | 模态框 |

暗色模式下阴影不可见，改用边框提供层次。

## 组件规范

### 按钮

| 变体 | 样式 |
|------|------|
| default | bg=Ink(#1A1A2E), text=white, radius=md |
| outline | border=Border, bg=transparent, hover:bg=Accent |
| ghost | bg=transparent, hover:bg=Accent |
| destructive | bg=Destructive(#C53030), text=white |

高度：sm=32px, default=36px, lg=40px

### 输入框

高度 36px，border=`--input`，focus ring=`--ring`(琥珀金)

### 卡片

bg=`--card`(white), radius=12px, shadow=`--shadow`, hover:shadow=`--shadow-lg`
padding=24px, transition=150ms

### 代码块

bg=`--muted`(#F5F3EF), border=`--border`, radius=`--radius-lg`
font=`--font-mono`(Geist Mono), size=14px

## 暗色模式

- 支持：`prefers-color-scheme` 自动检测 + 手动切换
- 背景使用墨色（`#1A1A2E`），不使用纯黑
- 暗色模式下阴影消失，用边框替代
- 琥珀金 Focus Ring 在明暗模式保持一致
- 通过 CSS Custom Properties 切换

## 交互状态

| 状态 | Light Mode | Dark Mode |
|------|-----------|-----------|
| Hover | bg → 琥珀半透明 | bg → 琥珀半透明 |
| Focus | 2px 琥珀金 ring | 2px 琥珀金 ring |
| Disabled | opacity: 0.4 | opacity: 0.4 |
| Loading | opacity 脉冲 (0.4→1) | opacity 脉冲 |

## 动效

| Token | Value | 用途 |
|-------|-------|------|
| `--duration-fast` | 100ms | hover 状态 |
| `--duration-normal` | 150ms | 展开/收起 |
| `--duration-slow` | 250ms | 页面过渡 |

缓动函数：`cubic-bezier(0.16, 1, 0.3, 1)`（ease-out）

偏好减少动效时禁用：`prefers-reduced-motion: reduce`

### 品牌动画

与 inkess-platform 一致：
- **inkDrop**: 2s infinite 脉冲动画（Logo 琥珀点缀）
- **inkFade**: 600ms ease-out 模糊淡入（元素入场）

## 响应式断点

| 名称 | 宽度 | 用途 |
|------|------|------|
| `sm` | 640px | 手机横屏 |
| `md` | 768px | 平板竖屏 |
| `lg` | 1024px | 平板横屏 / 小桌面 |
| `xl` | 1280px | 桌面 |
| `2xl` | 1536px | 大桌面 |
