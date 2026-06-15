# CCCONNECT — CLAUDE.md

## 项目概要

飞书 ↔ Claude Code 桥接机器人。用户在飞书发消息，机器人通过 WebSocket 接收事件，调用 `claude -p` 执行并返回结果。

## 目录结构

| 路径 | 说明 |
|------|------|
| `src/index.ts` | 入口，启动 WebSocket + 注册信号处理 |
| `src/config.ts` | Zod 配置校验，从 `.env` 加载 |
| `src/feishu/ws-client.ts` | 飞书 WebSocket 连接、自动重连、存活检测 |
| `src/feishu/event-handler.ts` | 消息事件路由（`/new`, `/status`, 普通消息） |
| `src/feishu/message-sender.ts` | 发送文本/卡片消息到飞书 |
| `src/llm/claude-cli.ts` | spawn `claude -p`，解析 JSON 输出 |
| `src/session/manager.ts` | 内存 session 管理 + 定时持久化 |
| `src/session/db.ts` | SQLite (better-sqlite3) 存储 chat ↔ claude session 映射 |
| `src/utils/logger.ts` | Pino 日志，开发环境 pino-pretty |
| `scripts/` | macOS launchd 自启动 plist + 安装脚本 |

## 工作流程

### 消息处理
1. 飞书 WebSocket 推送 `im.message.receive_v1`
2. `event-handler.ts` 解析消息，匹配命令或普通文本
3. 从 `session/manager` 获取/创建 session（绑定 claude session ID）
4. `runClaudeCLI()` spawn `claude -p <message> --resume <sessionId>`
5. 结果发回飞书（超 4000 字自动分片）

### 命令
- `/new` 或 `/reset` — 重置对话
- `/status` — 查看 session 状态

## 配置 (`.env`)

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `FEISHU_APP_ID` | 飞书应用 App ID | 必填 |
| `FEISHU_APP_SECRET` | 飞书应用 Secret | 必填 |
| `CLAUDE_MODEL` | 覆盖 Claude 模型 | （读取 settings.json） |
| `CLAUDE_PERMISSION_MODE` | 权限模式 | `acceptEdits` |
| `CLAUDE_EXTRA_DIRS` | 额外允许目录（逗号分隔） | 空 |
| `CLAUDE_TIMEOUT_MS` | 超时时间 | 300000 |
| `SESSION_TTL_MINUTES` | Session 过期时间 | 60 |
| `SESSION_DB_PATH` | SQLite 路径 | `~/.ccconnect/sessions.db` |
| `LOG_LEVEL` | 日志级别 | `info` |

## 关键注意事项

### 会话模型
- 一次只处理一个消息（`state: 'busy'`），无队列——claude CLI 不保证并行安全
- session 30 分钟无活动后清理
- 进程退出前 `flushAll()` 持久化所有 session

### `claude -p`
- 使用 `--output-format json` 解析结构化输出
- 首次消息创建 session ID，后续消息 `--resume` 恢复上下文
- 超时通过 spawn `timeout` 控制

### 飞书 WebSocket
- 60s 存活检测，5 分钟无事件自动重连
- 断线 5s 后自动重连

## 对话语言
- 始终使用中文与用户对话

## 编码规则
- TypeScript，严格模式，ES modules
- 仅依赖 `package.json` 中列出的包
- 错误不静默吞掉，至少 log
