# Colab Control — 基于 Google 官方 Colab REST API 的第三方算力控制插件

`colab-control`（v3.0.0）是一个**零外部 npm 依赖、全平台兼容（Windows / macOS / Linux）**的独立第三方 MCP / Antigravity 插件，完全基于 Google 官方发布的 [Colab REST API (`colaboratory.googleapis.com`)](https://developers.google.com/colab/api/reference/rest) 与标准 OAuth 2.0 授权实现，支持查询订阅等级与可用硬件规格、调度 GPU/TPU 运行时、通过授权 Jupyter WebSocket 远程执行 Python 代码及直传大文件。

> **免责与合规声明**：本项目为独立个人/第三方开源工具，与 Google 无任何官方关联。插件不内置任何第三方或官方扩展的 OAuth 密钥，也不调用任何非公开内部接口。使用本项目需严格遵守 [Google Colab Additional Terms of Service](https://colab.research.google.com/terms) 与 [Google Colab FAQ](https://research.google.com/colaboratory/faq.html)（仅限本人账号自用，禁止用于 SSH 穿透、远程代理、文件托管、挖矿、多账号绕过配额或向第三方转授算力）。

## 核心特性

- **100% 官方 API 控制面**：全面对接 `https://colaboratory.googleapis.com/v1beta`（`getSubscription`、`runtimespecs.list`、`runtimes.list`、`runtimes.create`、`runtimes.get`、`runtimes.delete`）及标准 `v1/operations` 轮询，支持 `requestId` 幂等与 `429/503` 指数退避重试。
- **合规 OAuth 2.0 认证（双模式）**：
  - **自有 GCP OAuth 2.0（Desktop App）**：通过面板、环境变量或 `colab_configure_oauth` 填入用户自有 Google Cloud 项目的 `client_id`、`client_secret` 与 `quota_project`（`x-goog-user-project`），使用标准 PKCE + `127.0.0.1` 本地回调登录，令牌以 `0600` 权限保存在 `${PLUGIN_DATA}/auth.json`。
  - **兼容官方 `google-colab-cli` 登录态**：若本机已通过官方 `google-colab-cli` 登录，可自动只读复用 `~/.config/colab-cli/token.json` 并在内存中静默刷新令牌（不修改 CLI 文件）。
- **零外部依赖**：纯 Node.js（>= 22 ESM，内置 `fetch` 与原生 `WebSocket`）实现，无需 `npm install` 或 Python 运行时。
- **授权数据面与大文件直传**：使用官方 `connectionInfo` 返回的 `url` 与短期 `X-Colab-Runtime-Proxy-Token`（到期前自动通过 `runtimes.get` 续期），通过标准 Jupyter WebSocket 执行代码，并通过 `GET /files/{path}` 与 `PUT /api/contents/{path}` 直传大文件（上传超过 30MB 自动分片）。
- **原生可视化面板**：内置符合 MCP Apps `2026-01-26` 规范的交互式控制中心（`ui://colab-control/dashboard`），支持侧边栏 `aux_pane` 与全局入口，一站式配置 OAuth 凭据、查看订阅等级/可用硬件规格及启停活跃实例。

## 前置配置（3 步）

### 方式 A：使用自有 Google Cloud OAuth 凭据（推荐）

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 选择或创建一个项目，启用 **Google Colab API**（`colaboratory.googleapis.com`）。
2. 前往 **APIs & Services → Credentials**，创建一个 **OAuth 2.0 Client ID**（应用类型选 **Desktop app**），获取 `Client ID` 和 `Client Secret`。
3. 打开插件侧边栏面板（或设置环境变量 `COLAB_OAUTH_CLIENT_ID`、`COLAB_OAUTH_CLIENT_SECRET`、`COLAB_QUOTA_PROJECT`），填入上述凭据与项目 ID，点击「发起 Google 授权」即可。

### 方式 B：复用官方 `google-colab-cli` 登录态

在终端安装并登录官方 CLI 后，无需重复配置 Client ID（建议同时设置环境变量 `COLAB_QUOTA_PROJECT` 为您的 GCP 项目 ID）：

```bash
pip install google-colab-cli
colab --auth oauth2 sessions
```

## 目录结构

```text
Antigravity-Colab-Plugin-Prompt/
├── README.md
├── LICENSE
└── colab-control/
    ├── plugin.json
    ├── mcp_config.json
    ├── README.md
    ├── assets/
    │   └── logo.svg
    ├── rules/
    │   └── colab-safety.md
    ├── skills/
    │   └── colab-compute/
    │       └── SKILL.md
    └── server/
        ├── index.mjs
        ├── colab-client.mjs
        └── dashboard.mjs
```

## 快速校验与安装

```bash
agy plugin validate --strict ./colab-control
agy plugin install ./colab-control
agy plugin list
```
