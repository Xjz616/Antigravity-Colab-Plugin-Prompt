# Colab Control — Google Antigravity 零配置原生 Colab 算力控制插件

`colab-control`（v2.1.0）是一个**零外部依赖、零手动配置、全平台兼容（Windows / macOS / Linux）**的 Google Antigravity 原生插件，支持在左侧边栏「插件」面板带专属图标直接打开「额度与授权」界面，点击「1. 发起 Google 授权」即可拉起浏览器登录并实时查看剩余 CCU 额度、调度 GPU/TPU 算力、通过原生 WebSocket 远程执行 Python 代码以及直传大文件。

## 核心特性

- **零配置自动弹网页登录**：安装即用，无需手动填写 `COLAB_ACCESS_TOKEN`、OAuth Client ID、Secret 或 GCP Quota Project。首次调用 `colab_balance`、`colab_auto_run` 等任意工具时，自动拉起系统默认浏览器完成 Google OAuth 2.0（PKCE + `127.0.0.1` 本地回调）授权，自动保存 `access_token` 与 `refresh_token` 至 `${PLUGIN_DATA}/auth.json` 并支持过期静默续期。
- **原生 `tun/m/` 后端直连**：参考 `googlecolab/google-colab-cli`，直接对接 `https://colab.research.google.com/tun/m/`（`ccu-info`、`assignments`、`assign`、`unassign`）与 `https://colab.pa.googleapis.com/v1/user-info`，无需启用任何 GCP 项目计费配额头。
- **零外部依赖**：纯 Node.js（>= 18 ESM，内置 `fetch` 与原生 `WebSocket`）实现，无需 `npm install`、`uv` 或 Python，客户端或 CLI 升级零配置丢失。
- **智能算力调度**：支持余额门槛保护、优先复用同规格实例、`L4 -> T4` 自动回退、传 `session` 复用远端 Python Kernel 状态，以及 `finally` 自动销毁防扣费。
- **大文件直传**：基于运行时代理 `/api/contents/` 与 `/files/` 接口直传，上传超过 30MB 自动分片。
- **原生设置页与余额可视化仪表盘**：内置符合 MCP Apps `2026-01-26` 规范的交互式面板（`ui://colab-control/dashboard`），支持侧边栏 `aux_pane` 与全局 `global` 入口，展示账号登录状态、剩余 CCU 额度、消耗速率、各卡型可用时长条形图与一键启停；同时为 CLI 提供 Unicode 进度条降级输出。

## 目录结构

```text
Antigravity-Colab-Plugin-Prompt/
├── README.md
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

安装完成后插件即自动处于 `enabled` 状态，直接在对话中说「查看 Colab 算力余额」或「打开 Colab 设置面板」即可触发浏览器一键登录。

## 提供的工具

| 工具名 | 说明 |
| :--- | :--- |
| `colab_open_settings` | 打开可视化设置与剩余额度面板（支持左侧边栏 `global` 与右侧边栏 `aux_pane` 入口） |
| `colab_login` | 显式触发零配置 Google OAuth 2.0 浏览器登录 |
| `colab_logout` | 退出登录并清除 `${PLUGIN_DATA}/auth.json` |
| `colab_balance` | 查询 CCU 余额、消耗速率、订阅等级与活跃实例（未登录自动弹浏览器，渲染仪表盘） |
| `colab_list_specs` | 列出当前账号可申请的 CPU/GPU/TPU 规格与订阅等级 |
| `colab_auto_run` | 一键自动登录、查余额、复用/开卡（默认 L4 回退 T4）、执行代码、自动销毁 |
| `colab_create_runtime` | 按卡型（`T4` / `L4` / `A100` / `H100` / `G4` / `TPU_V5E1` / `TPU_V6E1` / `CPU`）创建运行时 |
| `colab_exec` | 通过原生 Jupyter WebSocket 在指定运行时中执行 Python（支持传 `session` 复用 Kernel） |
| `colab_transfer_file` | 本地与 Colab 运行时间上传/下载文件（>30MB 自动分片） |
| `colab_stop_runtime` | 销毁单个或全部活跃运行时并刷新余额 |

## Windows 本地代理提示

若在 Windows 上使用本地代理访问 Google 服务，请在启动 Antigravity 的环境或系统环境变量中配置（Node.js 24 原生内置 `fetch` 需设置 `NODE_USE_ENV_PROXY=1` 才会读取代理变量）：

```powershell
$env:HTTP_PROXY  = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NODE_USE_ENV_PROXY = "1"
```

（请将 `7890` 替换为你本地代理的实际端口。）
