# Colab Control — Google Antigravity 原生 Colab 算力控制插件

`colab-control` 是一个零外部依赖、全平台兼容（Windows / macOS / Linux）的 Google Antigravity 原生插件，用于直接管理 Google Colab GPU/TPU 算力、实时监控 CCU 余额、远程执行 Python 代码以及直传大文件。

## 核心特性

- **升级后永久可用**：严格遵循 Antigravity 原生插件结构，凭证持久化在 `${PLUGIN_DATA}/auth.json`，客户端或 CLI 升级零配置丢失。
- **零外部依赖**：纯 Node.js（>= 18 ESM）实现，无需 `npm install`、`uv` 或 Python。
- **智能算力调度**：支持余额门槛保护、优先复用同规格实例、`L4 -> T4` 自动回退、长任务 `DEADLINE_EXCEEDED` 自动重连，以及 `finally` 自动销毁防扣费。
- **大文件直传**：基于运行时代理接口直传，超过 30MB 自动分片上传。
- **原生设置页可视化登录与余额看板**：通过 MCP Apps `2026-01-26` + Antigravity 侧边栏/全局入口（`aux_pane` & `global`），可在左侧边栏直接打开 **Colab Control** 设置页：支持 **Google OAuth 浏览器一键登录（PKCE + 自动续期）**、**本机 `gcloud` 一键导入**、**手动 Token 表单**，并在设置页顶部与看板中实时查看剩余 CCU 额度、消耗速率、各卡型预估可用时长与一键启停；同时为 CLI 提供 Unicode 进度条降级输出。

## 安装

```bash
agy plugin validate --strict ./colab-control
agy plugin install ./colab-control
agy plugin list
```

## 凭证配置

插件按以下优先级加载凭证：
1. `${PLUGIN_DATA}/auth.json`（推荐，在对话中调用 `colab_set_credentials` 工具一键持久化保存）
2. 环境变量 `COLAB_ACCESS_TOKEN` 与 `COLAB_QUOTA_PROJECT`

### 获取凭证方式
- **`COLAB_ACCESS_TOKEN`**：携带 `https://www.googleapis.com/auth/colaboratory` Scope 的 Google OAuth Bearer Token（例如通过 `gcloud auth print-access-token --scopes=https://www.googleapis.com/auth/colaboratory,https://www.googleapis.com/auth/cloud-platform` 获取）。
- **`COLAB_QUOTA_PROJECT`**：已在 Google Cloud Console 中启用 `colaboratory.googleapis.com` API 的 GCP 项目 ID。

### Windows 本地代理提示
若在 Windows 上使用本地代理访问 Google 服务，请确保在启动 Antigravity 或系统环境变量中配置：

```powershell
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:HTTP_PROXY  = "http://127.0.0.1:7890"
$env:NODE_USE_ENV_PROXY = "1"
```

> Node.js 24 原生内置 `fetch` 支持通过 `NODE_USE_ENV_PROXY=1` 自动读取 `HTTP_PROXY` / `HTTPS_PROXY`。

## 提供的工具

- `colab_open_settings`：打开可视化设置与剩余额度面板（支持左侧边栏 `global` 与右侧边栏 `aux_pane` 入口）
- `colab_balance`：查询 CCU 余额、消耗速率、订阅等级与活跃实例（渲染仪表盘）
- `colab_list_specs`：列出当前账号可申请的 CPU/GPU/TPU 规格
- `colab_auto_run`：一键查余额、复用/开卡、执行代码、自动销毁
- `colab_create_runtime`：按卡型（`T4` / `L4` / `A100` / `TPU_V5E1` / `CPU`）创建运行时
- `colab_exec`：在指定运行时/会话中执行代码，支持超时自动重连
- `colab_transfer_file`：本地与 Colab 运行时间上传/下载文件（>30MB 自动分片）
- `colab_stop_runtime`：销毁单个或全部活跃运行时并刷新余额
- `colab_set_credentials`：持久化保存 `access_token` 与 `quota_project` 到 `${PLUGIN_DATA}/auth.json`
