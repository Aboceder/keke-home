# 可可的喂养台

[English](./README.md) | 简体中文

宝宝可可的喂养记录应用：记录母乳、奶瓶、排便、睡眠与成长。家庭局域网内直接访问，无需登录。初版需求决策见 [requirements.md](./requirements.md)，当前功能以本文为准。

## 功能

- 🤱 **母乳计时**：选择左侧/右侧开始计时，结束后提醒「切换另一侧或结束喂奶」；单侧累计满 30 分钟自动结束并推送提醒；计时状态保存在服务器，锁屏/切后台不丢失；全局仅允许一条进行中的喂奶
- 🍼 **奶瓶记录**：时间 + 奶量（毫升）+ 备注，区分奶粉 / 母乳
- 💩 **排便记录**：时间 + 性状/颜色（固定选项，选「其他」需补充说明）+ 备注
- 😴 **睡眠记录**：入睡 / 醒来一键计时，也可手动补录；单次上限 8 小时，不足 1 分钟按误触丢弃
- 📊 **当日统计**：母乳次数、奶瓶次数与总量、总喂养次数、排便次数、当日睡眠时长、清醒间隔
- 🌙 **自动主题**：默认按设备本地时间 19:00–07:00 用 Dracula 深色，其余用 Sage 浅色；可手动切换并记住
- 🔄 **多设备自动同步**：可见页面每 2 秒轮询，慢请求完成前不叠加请求；加载失败时显示提示并支持重试
- 🔔 **Bark 提醒**：单侧 30 分钟自动结束、喂养间隔、睡眠遗忘、清醒间隔；其余提醒夜间静音时段不发
- 📈 **统计与报告**：近 7 / 14 / 30 天统计（含睡眠时长），可选 Bark 提醒、日报与周报；报告按北京时间的固定两小时时段统计喂养集中时间
- 📏 **成长记录**：身高体重折线图（体重单位斤、身高 cm），可只记体重不记身高；列表标出与上一次的增量与月龄
- 📱 **PWA 支持**：可安装的 manifest 与应用图标

## 口径说明

### 母乳计时的口径

单侧累计满 30 分钟自动结束该侧，记录按 30:00 封顶，并推送一条 Bark 提醒。结束后进入「切换另一侧 / 结束喂奶」状态；已满 30 分钟的一侧不能再继续。页面打开时靠 2 秒轮询触发，页面关闭时由服务端每 30 秒兜底检查。

### 睡眠的口径

跨天的一段睡眠（如 22:30 → 02:15）在两种口径下表现不同，这是有意设计的：

- **时间线**：按**入睡日期**归档，完整时段只出现在入睡那天（行尾标「跨天到 xx:xx」）
- **统计**（当日卡片、统计页、日报周报）：按**重叠拆分**，落在各天的部分分别计入

所以同一天的「时间线时长之和」与「统计时长」不相等，差额是前一天夜觉滑进来的部分与当天夜觉滑出去的部分。

睡眠与喂养互不阻塞，可以同时计时（喂奶哄睡）。同一类计时全局只能有一条，用与母乳计时相同的版本号乐观锁串行化。

### 主题

默认自动：按设备本地时间 19:00–07:00 用 Dracula 深色，其余用 Sage 浅色；可手动切换浅色/深色并记住。本次更新会把旧的手动主题偏好重置为自动一次。

## 技术栈

- Next.js 16 + React 19 + TypeScript
- Prisma + SQLite
- daisyUI 5 + Tailwind CSS 4
- pnpm

## 快速开始

```bash
pnpm install
pnpm prisma db push    # 初始化数据库
pnpm build
pnpm start --hostname 0.0.0.0
```

同一局域网内访问 `http://[服务器IP]:3000`。

时间统一使用北京时间（Asia/Shanghai），记录保存在本机 `prisma/dev.db`。

开发模式使用 `pnpm dev`，启动前同样会生成 Prisma Client。修改数据库模型后，需要完成对应的数据库升级并重新启动开发服务；热更新不会替换进程中已缓存的 Prisma Client。

## 环境变量

在项目根目录创建 `.env`（已被 `.gitignore` 忽略）。除需要年龄标签与月龄提示时的 `DATE_OF_BRITH` 外，其余均为可选。

| 变量 | 作用 | 默认值 |
| --- | --- | --- |
| `DATE_OF_BRITH` | 宝宝出生日期 `YYYY-MM-DD`，用于日龄、月龄与报告中的月龄提示；也兼容拼写 `DATE_OF_BIRTH` | — |
| `BARK_KEYS` | 逗号分隔的 Bark device key，允许直接粘贴完整 Bark URL（自动取末尾 key）；不设置则不发送推送 | — |
| `BARK_SERVER` | 自建 Bark 服务器地址 | `https://api.day.app` |
| `BARK_GROUP` | iPhone 通知中心里的通知分组 | `可可` |
| `BARK_ICON` | 通知图标 URL（需公网可访问） | — |
| `AI_API_KEY` | OpenAI 兼容对话接口的 API key，用于生成日报/周报的文字总结；未设置或调用失败时退回模板 | — |
| `AI_BASE_URL` | OpenAI 兼容接口地址 | `https://api.deepseek.com` |
| `AI_MODEL` | 模型名 | `deepseek-chat` |

## 定时任务

定时任务由 `src/instrumentation.ts` 在服务启动时注册一次（仅 Node.js 运行时，Edge 跳过；dev 热重载用全局标记防止重复注册）：

- 每 5 分钟检查一次喂养间隔：超过 4 小时未进食时提醒，冷却 1 小时；正在计时中不提醒。
- 每 30 秒检查一次单侧 30 分钟自动结束。
- 北京时间每天 00:01 推送日报（昨天对比前天，全天数据无遗漏）。
- 每周一 09:00 推送周报。
- 每周日 11:00 检查并提醒称重。

静音时段为北京时间 22:30–07:30：提醒类推送不发；日报与周报在白天发送，不受影响。

## 已有数据库更新

### 本次更新（自动主题 / 母乳计时）

没有数据库结构变更，不需要执行 SQL；重启应用并刷新页面即可。

### 成长记录

新增 `Growth` 一张表。已有数据库首次升级时先暂停应用并备份 `prisma/dev.db`，然后执行一次：

```bash
pnpm prisma db execute --file prisma/add-growth.sql --schema prisma/schema.prisma
```

### 睡眠记录（上一版）

新增 `Sleep` 与 `ActiveSleep` 两张表。已有数据库首次升级时先暂停应用并备份 `prisma/dev.db`，然后执行一次：

```bash
pnpm prisma db execute --file prisma/add-sleep.sql --schema prisma/schema.prisma
```

### 计时并发修复

新增 `ActiveFeeding.version` 可空字段。旧的进行中记录迁移后仍保留，首次操作时会生成版本；之后每次操作必须匹配最新版本，冲突或过期请求返回 HTTP 409。

```bash
pnpm prisma db execute --file prisma/add-active-feeding-version.sql --schema prisma/schema.prisma
```

### 通用说明

升级脚本只调整对应的表。完成后按原方式启动应用，并在已打开的设备上刷新页面。`pnpm build` 会生成与当前模型一致的 Prisma Client，但不会修改数据库；如果更新涉及数据库结构，需要先完成对应升级。全新安装按「快速开始」执行即可。

## 项目结构

```
prisma/
  schema.prisma            数据模型：Feeding、Bottle、Stool、ActiveFeeding、Sleep、Growth、ActiveSleep
  add-*.sql                增量表结构升级脚本
src/
  app/
    page.tsx               喂养台首页
    stats/page.tsx         统计与报告
    growth/page.tsx        成长记录
    api/                   REST 路由：feedings、bottles、stools、sleeps、growth、active、active-sleep、day、stats、timers
  components/              界面组件：喂养台、记录弹窗、图表、日期选择器、主题切换等
  lib/                     服务端逻辑：进行中喂奶/睡眠、睡眠计算、报告、AI 总结、Bark、定时任务、Prisma、时间工具
  instrumentation.ts       服务启动时注册定时任务
public/                    静态资源、PWA manifest、图标
```

## 许可证

本项目为私人自用项目，保留所有权利。
