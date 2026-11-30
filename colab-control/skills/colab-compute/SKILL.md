---
name: colab-compute
description: 使用 Google Colab 原生算力控制插件查询 CCU 余额、自动调度 GPU/TPU 运行时、远程执行 Python 代码、直传大文件并自动销毁实例。当用户需要在 Colab 上跑 GPU/TPU 任务、查看算力余额或管理 Colab 运行时使用。
---

# Colab Compute 技能操作指南

本技能用于指导 Agent 安全、高效、低成本地使用 `colab-control` 插件提供的 9 个核心 MCP 工具。

## 工具速查

| 工具名 | 用途 |
| :--- | :--- |
| `colab_open_settings` | 打开可视化设置与剩余额度面板（支持侧边栏/全局页），进行浏览器 OAuth 登录、gcloud 导入或手动保存 Token，并直接查看剩余 CCU 额度 |
| `colab_balance` | 并发查询 CCU 余额、消耗速率、订阅等级与活跃实例，渲染交互式仪表盘 |
| `colab_list_specs` | 列出当前账号有资格申请的 CPU / GPU / TPU 规格 |
| `colab_auto_run` | 一键自动调度：查余额 -> 复用或开卡（默认 L4 回退 T4）-> 执行 -> 自动销毁新卡 |
| `colab_create_runtime` | 手动按卡型创建运行时（`T4` / `L4` / `A100` / `TPU_V5E1` / `CPU`） |
| `colab_exec` | 在指定 `runtime` 或 `session` 中执行 Python 代码（支持 `DEADLINE_EXCEEDED` 自动重连） |
| `colab_transfer_file` | 在本地路径与 Colab 运行时路径间直传文件（>30MB 自动分片） |
| `colab_stop_runtime` | 销毁单个活跃运行时或 `stop_all: true` 一键清空，并刷新余额仪表盘 |
| `colab_set_credentials` | 将 `access_token` 和 `quota_project` 持久化保存到 `${PLUGIN_DATA}/auth.json` |

## 推荐工作流

### 1. 首次使用或认证报错时
- 若调用接口提示缺少凭证或返回 `401`/`403`，**优先调用 `colab_open_settings`（`tab: "login"`）打开可视化登录与设置面板**，引导用户通过「浏览器 Google OAuth 一键登录」、「本机 gcloud 一键导入」或「手动粘贴 Token」完成授权；或直接接收用户提供的凭证并调用 `colab_set_credentials` 持久化保存。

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
当任务需要上传本地数据/代码、分多步调试、再下载产物时：
1. 调用 `colab_balance` 检查余额与已有实例。
2. 若无可用实例，调用 `colab_create_runtime` 启动目标卡型，记录返回的 `runtime` 标识。
3. 调用 `colab_transfer_file`（`direction: "upload"`）上传数据集、权重或代码包。
4. 调用 `colab_exec` 分步执行代码；若任务耗时较长，务必传入 `session` 参数，以便在遇到 `DEADLINE_EXCEEDED` 时自动用同一 `execution_id` 重连取回结果。
5. 调用 `colab_transfer_file`（`direction: "download"`）拉取训练产物。
6. **任务完成后必须调用 `colab_stop_runtime`** 释放实例，防止持续扣费。
