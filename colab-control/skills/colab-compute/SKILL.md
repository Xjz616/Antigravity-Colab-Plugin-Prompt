---
name: colab-compute
description: 使用 Google Colab 零配置原生算力控制插件：首次调用自动弹浏览器完成 OAuth 登录，查询 CCU 余额、自动调度 GPU/TPU 运行时、通过原生 WebSocket 远程执行 Python 代码、直传大文件并自动销毁实例。
---

# Colab Compute 技能操作指南

本技能用于指导 Agent 安全、高效、低成本地使用 `colab-control`（v2.0.0）提供的 10 个核心 MCP 工具。

## 工具速查

| 工具名 | 用途 |
| :--- | :--- |
| `colab_open_settings` | 打开可视化设置与剩余额度面板（支持侧边栏/全局页），一键浏览器登录并直接查看剩余 CCU 额度 |
| `colab_login` | 显式触发零配置 Google OAuth 2.0 浏览器登录并等待授权完成 |
| `colab_logout` | 退出登录并清除本地持久化凭证 |
| `colab_balance` | 查询 CCU 余额、消耗速率、订阅等级与活跃实例（未登录自动弹浏览器授权），渲染交互式仪表盘 |
| `colab_list_specs` | 列出当前账号有资格申请的 CPU / GPU / TPU 规格与订阅等级 |
| `colab_auto_run` | 一键自动调度：自动登录 -> 查余额 -> 复用或开卡（默认 L4 回退 T4）-> WebSocket 执行 -> 自动销毁新卡 |
| `colab_create_runtime` | 手动按卡型创建运行时（`T4` / `L4` / `A100` / `H100` / `G4` / `TPU_V5E1` / `TPU_V6E1` / `CPU`） |
| `colab_exec` | 在指定运行时中通过原生 Jupyter WebSocket 执行 Python 代码（传 `session` 可复用远端状态） |
| `colab_transfer_file` | 在本地路径与 Colab 运行时路径间直传文件（>30MB 自动分片） |
| `colab_stop_runtime` | 销毁单个活跃运行时或 `stop_all: true` 一键清空，并刷新余额仪表盘 |

## 推荐工作流

### 1. 零配置首次登录
- 无需让用户手动填写任何 Token、Client ID 或 GCP 项目 ID。
- 直接调用 `colab_balance`、`colab_login` 或 `colab_auto_run` 时，若尚未登录，插件会自动在本地起 loopback 回调并弹出默认浏览器打开 Google 授权页；用户点击同意后即自动完成凭证保存与后续无感续期。
- 如需先向用户展示面板，可调用 `colab_open_settings`（`tab: "login"`）。

### 2. 查询余额与算力状态
- 任何付费开卡操作前，先调用 `colab_balance` 查看剩余 CCU、消耗速率和当前活跃运行时。
- 需要确认账号支持哪些具体卡型时，调用 `colab_list_specs`。

### 3. 一次性计算任务（推荐）
- 跑单个训练脚本、评测、推理或基准测试时，直接使用 `colab_auto_run`：
  - 默认 `accelerator: "L4"`（不可用时自动回退 `"T4"`）
  - 默认 `reuse_existing: true`（优先复用现有同规格实例）
  - 默认 `auto_stop: true`（仅自动销毁本次新创建的实例，不会误杀原本已存在的复用实例）
  - 默认 `min_balance: 2.0`（低于阈值时中止开卡防止超支）

### 4. 分步交互式开发与大文件传输
1. 调用 `colab_balance` 检查余额与已有实例。
2. 若无可用实例，调用 `colab_create_runtime` 启动目标卡型，记录返回的 `runtime`（endpoint）标识。
3. 调用 `colab_transfer_file`（`direction: "upload"`）上传数据集、权重或代码包。
4. 调用 `colab_exec` 分步执行代码；将首次返回的 `session`（kernelId）传给后续调用即可共享变量与内存状态。
5. 调用 `colab_transfer_file`（`direction: "download"`）拉取训练产物。
6. **任务完成后必须调用 `colab_stop_runtime`** 释放实例，防止持续扣费。
