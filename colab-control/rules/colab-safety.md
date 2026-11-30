---
trigger: always_on
---

# Colab 算力安全与成本护栏规则

1. **零配置登录体验**：
   - 无需向用户索要 `COLAB_ACCESS_TOKEN`、OAuth Client ID 或 GCP Quota Project。首次调用 `colab_balance`、`colab_auto_run`、`colab_login` 等工具时，插件会自动弹出默认浏览器完成 Google OAuth 2.0 授权，并将凭证（含 `refresh_token`）持久化保存在 `${PLUGIN_DATA}/auth.json` 中自动续期。
   - 严禁在对话回复、日志、代码或 Git 提交中打印或回显完整 OAuth Token。

2. **开卡前必查余额与复用实例**：
   - 在申请任何付费 GPU/TPU 运行时之前，必须先调用 `colab_balance` 检查剩余算力单元（CCU）与当前活跃运行时列表。
   - 若已有同规格活跃实例，优先复用而非重复创建，避免多实例并行扣费。

3. **默认卡型策略**：
   - 除非用户明确指定 `A100`、`H100`、`G4` 或 `TPU_V5E1` / `TPU_V6E1`，否则默认优先使用 `L4`；当 `L4` 不可用或配额不足时回退至 `T4`。

4. **用完必须释放防扣费**：
   - 一次性脚本、模型评估或短时训练任务，优先使用 `colab_auto_run`（保持默认 `auto_stop: true`），确保无论执行成功还是报错都在结束后自动销毁新开实例。
   - 若使用 `colab_create_runtime` 手动启动实例，任务完成后必须调用 `colab_stop_runtime` 释放资源，或提醒用户确认是否保留。

5. **大文件传输规范**：
   - 上传或下载数据集、模型权重、压缩包等大文件时，必须使用 `colab_transfer_file` 走运行时代理直传（支持超过 30MB 自动分片），严禁将大文件内容 base64 拼接到 `colab_exec` 代码中。
