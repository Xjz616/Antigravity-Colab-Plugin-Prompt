---
trigger: always_on
---

# Colab 算力合规与安全护栏规则

1. **官方 API 与自有凭据规范**：
   - 本插件仅通过 Google 官方 `colaboratory.googleapis.com` REST API 及运行时返回的授权 `connectionInfo` 访问 Colab，不内置任何第三方或官方扩展的 OAuth Client ID / Secret。
   - 用户需使用自己 Google Cloud 项目创建的 Desktop OAuth 2.0 凭据（及 `quota_project`），或复用官方 `google-colab-cli` 登录后的本地令牌（`~/.config/colab-cli/token.json`）。
   - 严禁在对话回复、日志、代码或 Git 提交中打印或回显完整 OAuth Token 或 Client Secret。

2. **开卡前先查资格与复用实例**：
   - 在申请任何 GPU/TPU 运行时之前，先调用 `colab_status`（或 `colab_list_specs`）确认当前账号的订阅等级、有资格使用的规格（`eligible: true`）与活跃运行时列表。
   - 若已有同规格活跃实例，优先复用而非重复创建；需要隔离上下文时优先复用运行时并新建 Kernel Session。

3. **默认卡型策略**：
   - 除非用户明确指定 `A100`、`H100`、`G4` 或 `TPU_V5E1` / `TPU_V6E1`，否则默认优先使用 `L4`；当 `L4` 无资格或无余量时回退至 `T4`。

4. **用完必须释放防扣费**：
   - 一次性脚本、模型评估或短时训练任务，优先使用 `colab_auto_run`（保持默认 `auto_stop: true`），确保无论执行成功还是报错都在结束后自动销毁新开实例。
   - 若使用 `colab_create_runtime` 手动启动实例，任务完成后必须调用 `colab_stop_runtime` 释放资源，或提醒用户确认是否保留。

5. **大文件传输规范**：
   - 上传或下载数据集、模型权重、压缩包等大文件时，使用 `colab_transfer_file` 走官方 `connectionInfo` 授权的 Jupyter 文件通道（支持超过 30MB 自动分片），严禁将大文件内容 base64 拼接到 `colab_exec` 代码中。

6. **遵守 Google Colab 服务条款与 FAQ 限制**：
   - 严禁将 Colab 运行时用于 SSH 穿透、远程桌面、代理服务、文件/媒体托管、加密货币挖矿、P2P/BT 下载、多账号绕过配额限制或任何违反 Google Colab Additional Terms of Service 与 FAQ 的用途。
   - 仅限账号本人自用，不得通过公开链接或代理向第三方提供直接或间接的 Colab 算力访问。
