# CCCONNECT — 飞书 ↔ Claude Code 桥接

在飞书上使用 Claude Code，**支持接手 VS Code 中的进行中对话**，手机上无缝续聊。

```
飞书  ──WebSocket──▶  CCCONNECT  ──spawn claude -p──▶  Claude Code (DeepSeek / Anthropic)
  ◀──REST API────                ◀──stdout JSON────
```

## 为什么选 CCCONNECT

| | [cc-connect](https://github.com/connect-ai/cc-connect) | CCCONNECT |
|---|---|---|
| 语言 | Go | TypeScript (~600 行) |
| 平台 | 10 种（飞书/微信/Slack...） | 飞书 |
| Agent | 7 种（Claude/Cursor/Codex...） | Claude Code |
| VS Code 会话共享 | ❌ | ✅ **独家功能** |
| 跨项目切换 | 需配多个 project | ✅ `/sessions` + `/resume` |
| 安装 | `npm i -g cc-connect` | clone + npx tsx |

**CCCONNECT 不做大而全，做一件事做到极致：把 VS Code 里的 Claude Code 对话带到飞书上。**

## 独家功能：VS Code 会话共享

你在 VS Code 里和 Claude 讨论到一半，出门了，打开飞书：

```
/sessions
```

```
📂 Sessions (recent 10):

1. 🟢 531b155b... my-project 402020KB (20s ago)
2. 🔒 a1b2c3d4... another-repo 12345KB (1m ago)

🔒=VS Code占用  🟢=可接手
/resume <number> to switch
```

```
/resume 1
```

```
🔗 Switched to 531b155b... (my-project)
```

然后直接接着聊，Claude 记得你们之前在 VS Code 里讨论的所有内容。

**原理**：扫描 `~/.claude/projects/` 下的 `.jsonl` 对话文件，自动重建 session 元数据，从正确的项目目录 spawn `claude -p --resume`。

- 🟢 = VS Code 已关闭，对话可接手
- 🔒 = VS Code 仍在运行，对话被锁定（防止冲突）

## 快速开始

### 1. 前置条件

- Node.js ≥ 18
- Claude Code 已安装（`claude` 命令可用）
- 飞书应用（需开启「机器人」能力）
- macOS（目前仅支持 macOS，Windows PR 欢迎）

### 2. 安装

```bash
git clone https://github.com/BillX789/CCconnectfeishu.git
cd CCconnectfeishu
npm install
cp .env.example .env
# 编辑 .env 填入飞书凭证
```

### 3. 配置

```bash
# .env
FEISHU_APP_ID=cli_xxxxxxxxxxxxxxxx
FEISHU_APP_SECRET=your_app_secret

# 可选：覆盖 Claude Code 默认模型（不设则读 ~/.claude/settings.json）
CLAUDE_MODEL=deepseek-v4-flash

# 可选：权限模式（默认 acceptEdits，设为 bypassPermissions 自动批准所有工具调用）
CLAUDE_PERMISSION_MODE=bypassPermissions

# 可选：额外允许访问的目录
CLAUDE_EXTRA_DIRS=/Users/you/Desktop

# 可选：超时时间（毫秒，默认 5 分钟）
CLAUDE_TIMEOUT_MS=600000
```

### 4. 运行

```bash
npm run dev
```

### 5. 开机自启（macOS）

```bash
bash scripts/install.sh
```

这会将 launchd plist 安装到 `~/Library/LaunchAgents/`，进程崩溃自动重启。

## 命令

| 命令 | 功能 |
|---|---|
| 普通消息 | 发给 Claude Code，自动续接当前会话 |
| `/new` 或 `/reset` | 重置会话，开始新对话 |
| `/status` | 查看当前会话状态 |
| `/sessions` | 列出所有可用 VS Code 会话 |
| `/resume <编号>` | 切换到指定会话（🔒锁定的不可切换） |

## 架构

```
src/
├── index.ts              # 入口：启动 WS + 注册信号处理
├── config.ts             # Zod 配置校验，从 .env 加载
├── feishu/
│   ├── ws-client.ts      # 飞书 WebSocket 连接、自动重连、存活检测
│   ├── event-handler.ts  # 消息路由（/new /status /sessions /resume + 普通消息）
│   └── message-sender.ts # REST API 发送文本消息到飞书
├── llm/
│   └── claude-cli.ts     # spawn claude -p，会话发现，元数据重建
├── session/
│   ├── manager.ts        # 内存 session 管理 + 定时持久化
│   └── db.ts             # SQLite (better-sqlite3) 存储 chat ↔ session 映射
└── utils/
    └── logger.ts         # Pino 日志
```

### 消息处理流程

```
飞书推送消息 → WS Client 接收
  → Event Handler 解析命令
    → /new? → 重置会话
    → /sessions? → 扫描 ~/.claude/projects/ 列出会话
    → /resume N? → 切换到指定会话
    → 普通消息 → Session Manager 获取当前 sessionId
      → runClaudeCLI() spawn claude -p --resume <id>
        → stdout JSON 解析
          → 文本发回飞书（超 4000 字自动分片）
```

### 会话模型

- 每个飞书对话 = 一个独立的 Claude Code 会话
- 同一时间只处理一条消息（`state: 'busy'`），无队列
- 30 分钟无活动自动清理
- 进程退出前 `flushAll()` 持久化到 SQLite

## 与 cc-connect 的关系

cc-connect 是优秀的通用方案（11.7k stars），覆盖多平台多 Agent。CCCONNECT 专注一个场景：

> **VS Code → 飞书 的无缝上下文迁移**

如果你只需要飞书 + Claude Code，且看重 VS Code 会话共享，CCCONNECT 更轻量、更聚焦。

## License

MIT
