---
name: colab-compute
description: 使用基于 Google 官方 Colab REST API (colaboratory.googleapis.com) 的第三方算力控制插件：通过用户自有 GCP OAuth 2.0 凭据或官方 google-colab-cli 令牌，查询订阅等级与可用硬件规格、自动调度 GPU/TPU 运行时、通过授权 Jupyter WebSocket 执行 Python 代码并直传大文件。
---

# Colab Compute 技能操作指南

本技能用于指导 Agent 合规、高效、低成本地使用 `colab-control`（v3.0.0）提供的官方 API MCP 工具。

## 工具速查

| 工具名 | 用途 |
| :--- | :--- |
| `colab_open_settings` | 打开可视化控制面板（侧边栏/全局页），配置用户自有 GCP OAuth 凭据、发起授权并查看状态 |
| `colab_configure_oauth` | 保存用户自有 GCP 项目的 `client_id`、`client_secret` 与 `quota_project`（本地 0600 持久化） |
| `colab_login` | 使用用户自有 GCP OAuth 凭据发起标准 OAuth 2.0（PKCE）浏览器登录 |
| `colab_logout` | 退出登录并清除本地持久化授权令牌 |
| `colab_status` | 通过官方 `v1beta/subscription`、`v1beta/runtimespecs`、`v1beta/runtimes` 查询订阅等级、可用规格与活跃实例（`colab_balance` 为其兼容别名） |
| `colab_list_specs` | 列出当前账号有资格申请的 CPU / GPU / TPU 运行时规格（`eligible: true/false`） |
| `colab_auto_run` | 一键自动调度：校验授权 -> 优先复用同规格活跃实例或按可用规格创建（默认 L4 回退 T4）-> WebSocket 执行 -> `finally` 自动销毁新实例 |
| `colab_create_runtime` | 调用官方 `POST v1beta/runtimes` 按指定卡型创建运行时（`CPU` / `T4` / `L4` / `A100` / `H100` / `G4` / `TPU_V5E1` / `TPU_V6E1`） |
| `colab_exec` | 通过官方 `connectionInfo` 授权的 Jupyter WebSocket 执行 Python 代码（传 `session` 可复用远端状态） |
| `colab_transfer_file` | 通过官方 `connectionInfo` 的 `GET /files/{path}` 与 `PUT /api/contents/{path}` 直传大文件（>30MB 自动分片） |
| `colab_stop_runtime` | 调用官方 `DELETE v1beta/runtimes/{id}` 销毁单个活跃运行时或 `stop_all: true` 清空全部实例 |

## 推荐工作流

### 1. 首次授权（二选一）
- **方式 A（自有 GCP OAuth 2.0）**：用户在自己的 Google Cloud 项目启用 `colaboratory.googleapis.com` 并创建桌面端 OAuth 凭据，通过 `colab_open_settings` 面板或 `colab_configure_oauth` 填入 `client_id`、`client_secret`、`quota_project`，再调用 `colab_login` 完成浏览器授权。
- **方式 B（复用官方 `google-colab-cli`）**：若用户已在终端运行官方 `colab --auth oauth2 sessions` 完成登录，插件会自动只读检测 `~/.config/colab-cli/token.json` 并在内存中刷新令牌（不覆写 CLI 文件）。

### 2. 查询订阅等级与可用硬件
- 开卡前先调用 `colab_status` 或 `colab_list_specs` 确认账号订阅等级、有资格使用的规格及当前活跃实例。

### 3. 一次性计算任务（推荐）
- 运行单个训练脚本、评测、推理或基准测试时，直接使用 `colab_auto_run`：
  - 默认 `accelerator: "L4"`（无资格或无余量时自动回退 `"T4"`）
  - 默认 `reuse_existing: true`（优先复用现有同规格实例）
  - 默认 `auto_stop: true`（仅自动销毁本次新创建的实例，不误删复用实例）

### 4. 分步交互式开发与大文件传输
1. 调用 `colab_status` 检查可用规格与活跃实例。
2. 如无可用实例，调用 `colab_create_runtime` 启动目标卡型，记录返回的 `runtime`（`runtimes/{id}`）。
3. 调用 `colab_transfer_file`（`direction: "upload"`）上传数据集、权重或代码包。
4. 调用 `colab_exec` 分步执行代码；将首次返回的 `session`（kernelId）传给后续调用即可复用远端变量与内存状态。
5. 调用 `colab_transfer_file`（`direction: "download"`）拉取产物。
6. **任务完成后调用 `colab_stop_runtime`** 释放资源。
