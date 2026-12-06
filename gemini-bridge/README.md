# Colab Control — Gemini 远程 MCP 连接方案（永久域名 + 轻量 OAuth 2.1）

本目录（`gemini-bridge/`）提供将本地 `colab-control`（v3.0.0，基于 Google 官方 `colaboratory.googleapis.com` REST API）封装为 **Streamable HTTP MCP 服务**，并通过 **Cloudflare Named Tunnel 独立子域名 + 标准 MCP OAuth 2.1** 安全接入 Gemini 客户端的完整部署方案。

> **合规与安全提示**：本方案严格遵循 Google Colab 服务条款，**仅限账号本人自用**。请勿将公网地址或授权口令提供给第三方，也不得对外共享个人 Colab 算力。

## 架构总览

```text
Gemini 客户端
   │  HTTPS (TLS 1.3) + 标准 MCP OAuth 2.1 Bearer Token
   ▼
Cloudflare Edge (colab.<你的域名>)
   │  Cloudflare Named Tunnel（可与 Master Hub 共用同一个 cloudflared 进程，独立子域名路由直连 28791）
   ▼
本机 127.0.0.1:28791 (gemini-bridge/bridge-daemon.mjs + mcp-oauth21.mjs)
   │  stdio MCP (单次调用超时 600s，适配 Colab 长任务)
   ▼
../colab-control/server/index.mjs (官方 Google Colab REST API v1beta)
```

## 前置条件

1. **Node.js >= 22**（`colab-control` 使用原生 `fetch` 与 `WebSocket`）。
2. 已按仓库根目录 [README.md](../README.md) 完成 **Colab Control v3.0.0** 的自有 GCP OAuth 2.0 授权（确认本机已可调用官方 `colaboratory.googleapis.com`）。
3. 拥有一个已托管至 Cloudflare 的域名与运行中的 **Cloudflare Named Tunnel**（可复用同一条隧道，单独新增一条子域名路由即可，无需多跑第二个 `cloudflared` 进程）。

## 部署步骤（4 步完成）

### 第 1 步：安装桥接依赖
```bash
cd gemini-bridge
npm install
```

### 第 2 步：配置 `config.json` 与授权口令
1. 复制 `config.example.json` 为 `config.json`：
   - `port`：默认 `28791`
   - `publicDomain`：填入你分配给 Colab 的独立子域名（例如 `colab.example.com`）
   - `secretPath`：生成一个随机 32 位十六进制路径（例如 `/mcp-` + `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`）
   - `oauthEnabled`：保持 `true`
2. 首次启动会自动在 `gemini-bridge/mcp-oauth-passphrase.txt` 生成 16 位本机授权口令（也可提前用记事本改成自己好记的密码）。

### 第 3 步：在 Cloudflare Named Tunnel 添加独立子域名路由
登录 [Cloudflare Zero Trust 控制台](https://one.dash.cloudflare.com/) → **网络（Networks）→ 隧道（Tunnels）** → 打开你的隧道 → **路由（Routes）→ 添加路由（已发布的应用程序）**：
- **子域名**：`colab`
- **域**：选择你的域名（如 `example.com`）
- **Service URL**：`http://127.0.0.1:28791`

该路由直连本机 `28791`，与 `28790`（Master Hub）完全解耦，互不依赖。

### 第 4 步：启动桥接服务并校验
1. Windows 双击 `gemini-bridge/start-bridge.vbs` 后台静默启动（或在终端运行 `npm start`）。
2. 在终端验证公网连通性与 OAuth 2.1 发现端点（应返回 `HTTP 200`）：
```powershell
Invoke-WebRequest "https://colab.example.com/health" -UseBasicParsing
Invoke-WebRequest "https://colab.example.com/.well-known/oauth-protected-resource" -UseBasicParsing
```
3. 不带 Token 访问 `https://colab.example.com/mcp-<你的secretPath>` 应返回 `HTTP 401`（说明 OAuth 2.1 门禁已生效）。

## 在 Gemini 客户端接入

1. 在 Gemini 客户端的 **MCP / 扩展连接器设置** 中添加远程 MCP 服务器：
   - **名称**：`Colab Control`
   - **网址**：`https://colab.example.com/mcp-<你的secretPath>`
   - **认证方式**：保持默认（自动识别 OAuth 2.1）
2. 点击连接后，在弹出的中文授权确认页输入 `gemini-bridge/mcp-oauth-passphrase.txt` 中的本机口令并点击 **「批准授权」**（按回车也可）。
3. 授权完成后即可直接在 Gemini 对话中调用 `colab_status`、`colab_list_specs`、`colab_auto_run`、`colab_exec`、`colab_transfer_file`、`colab_stop_runtime` 等全部工具。

## 日常维护与安全管理

- **修改授权口令**：直接编辑 `gemini-bridge/mcp-oauth-passphrase.txt` 保存即生效。
- **一键吊销全部已签发令牌**：删除 `gemini-bridge/oauth-store.json` 并重启 `28791` 服务即可强制所有已连接客户端重新授权。
- **开机自启**：将 `gemini-bridge/start-bridge.vbs` 的快捷方式放入 Windows 启动文件夹（`Win+R` → `shell:startup`）。
