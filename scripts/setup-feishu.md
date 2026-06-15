# 飞书 Bot 创建步骤

## 1. 登录飞书开放平台

打开 https://open.feishu.cn ，用飞书账号登录。

## 2. 创建企业自建应用

- 点击「创建应用」→「企业自建应用」
- 填写应用名称（如 "CCCONNECT"）和描述
- 选择「机器人」能力

## 3. 获取凭证

进入应用详情页 →「凭证与基础信息」:
- 复制 **App ID** (格式: `cli_xxxxxxxxxxxx`)
- 复制 **App Secret**

填入 `.env` 文件:
```
FEISHU_APP_ID=cli_xxxxxxxxxxxx
FEISHU_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

## 4. 配置权限

进入「权限管理」，添加以下权限:
- `im:message` — 获取用户发送给 Bot 的消息
- `im:message:send_as_bot` — 以 Bot 身份发送消息
- `im:message.p2p:send_as_bot` — Bot 私聊用户

> 个人用户自用应用不需要审核，添加后即时生效。

## 5. 配置事件订阅

进入「事件订阅」:
- **请求地址**: 留空（使用 WebSocket 模式，不需要公网 URL）
- 点击「添加事件」，搜索 `接收消息`，订阅 `im.message.receive_v1` 事件

## 6. 发布应用

- 进入「版本管理与发布」→「创建版本」
- 填写版本号（如 `1.0.0`）和更新说明
- 提交后立即生效（自用应用无需审批）

## 7. 运行 Bot

```bash
cd /path/to/CCCONNECT
npm run dev
```

看到 `Feishu WebSocket connected` 即表示连接成功。

## 8. 测试

- 在飞书里搜索你的 Bot 名称
- 发起私聊，发一条消息
- Bot 应回复 LLM 的响应
