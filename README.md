# Antigravity-Colab-Plugin-Prompt

Google Antigravity 原生 Colab 算力控制插件（`colab-control`）仓库。

## 目录结构

```text
colab-control/
├── plugin.json
├── mcp_config.json
├── README.md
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

详细配置与使用说明请查看 [colab-control/README.md](./colab-control/README.md)。
