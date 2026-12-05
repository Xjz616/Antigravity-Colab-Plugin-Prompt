# Colab Control（v3.0.0）

基于 Google 官方 [Colab REST API (`colaboratory.googleapis.com`)](https://developers.google.com/colab/api/reference/rest) 的零依赖第三方算力控制插件。

> 独立个人/第三方开源项目，与 Google 无官方关联。使用请遵守 [Google Colab 服务条款](https://colab.research.google.com/terms) 与 [FAQ](https://research.google.com/colaboratory/faq.html)。

## 快速开始

1. 在自己的 Google Cloud 项目中启用 `colaboratory.googleapis.com`，创建 **Desktop app** 类型 OAuth 2.0 凭据。
2. 在插件侧边栏「状态与授权」面板中填入 `Client ID`、`Client Secret` 与 `Quota Project`（或通过环境变量 `COLAB_OAUTH_CLIENT_ID` / `COLAB_OAUTH_CLIENT_SECRET` / `COLAB_QUOTA_PROJECT` 提供；亦可直接复用官方 `google-colab-cli` 登录后的 `~/.config/colab-cli/token.json`）。
3. 点击「发起 Google 授权」或调用 `colab_login`，授权完成后即可使用 `colab_status`、`colab_list_specs`、`colab_auto_run`、`colab_exec`、`colab_transfer_file`、`colab_stop_runtime` 等工具。

## 合规说明

- 不内置任何第三方或官方扩展的 OAuth 密钥。
- 不调用任何非公开 `tun/m/` 接口，不抓取非公开 CCU 余额字段。
- 仅限本人账号自用，请勿将本插件或关联隧道开放给第三方共享 Colab 算力。
