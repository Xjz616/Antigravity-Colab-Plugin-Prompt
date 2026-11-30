export const DASHBOARD_URI = 'ui://colab-control/dashboard';
export const DASHBOARD_MIME_TYPE = 'text/html;profile=mcp-app';

export const CARD_RATES = [
  { id: 'T4', label: 'T4 GPU', rate: 1.15 },
  { id: 'L4', label: 'L4 GPU', rate: 1.75 },
  { id: 'TPU_V5E1', label: 'TPU v5e-1', rate: 2.9 },
  { id: 'A100_40G', label: 'A100 40G', rate: 5.4 },
  { id: 'A100_80G', label: 'A100 80G', rate: 7.5 },
];

export function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Colab Control 设置与算力仪表盘</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: var(--color-background-primary, #ffffff);
      --bg-card: var(--color-background-secondary, #f6f8fa);
      --bg-subtle: var(--color-background-tertiary, #eef1f5);
      --text: var(--color-text-primary, #1f2328);
      --text-muted: var(--color-text-secondary, #59636e);
      --border: var(--color-border-primary, #d0d7de);
      --accent: #1a73e8;
      --accent-hover: #1557b0;
      --green: #1a7f37;
      --yellow: #bf8700;
      --red: #cf222e;
      --font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      --radius: 10px;
    }

    @media (prefers-color-scheme: dark) {
      :root {
        --bg: var(--color-background-primary, #0d1117);
        --bg-card: var(--color-background-secondary, #161b22);
        --bg-subtle: var(--color-background-tertiary, #21262d);
        --text: var(--color-text-primary, #e6edf3);
        --text-muted: var(--color-text-secondary, #8b949e);
        --border: var(--color-border-primary, #30363d);
        --accent: #58a6ff;
        --accent-hover: #79c0ff;
        --green: #3fb950;
        --yellow: #d29922;
        --red: #f85149;
      }
    }

    [data-theme="dark"] {
      --bg: var(--color-background-primary, #0d1117);
      --bg-card: var(--color-background-secondary, #161b22);
      --bg-subtle: var(--color-background-tertiary, #21262d);
      --text: var(--color-text-primary, #e6edf3);
      --text-muted: var(--color-text-secondary, #8b949e);
      --border: var(--color-border-primary, #30363d);
      --accent: #58a6ff;
      --accent-hover: #79c0ff;
      --green: #3fb950;
      --yellow: #d29922;
      --red: #f85149;
    }

    [data-theme="light"] {
      --bg: var(--color-background-primary, #ffffff);
      --bg-card: var(--color-background-secondary, #f6f8fa);
      --bg-subtle: var(--color-background-tertiary, #eef1f5);
      --text: var(--color-text-primary, #1f2328);
      --text-muted: var(--color-text-secondary, #59636e);
      --border: var(--color-border-primary, #d0d7de);
      --accent: #1a73e8;
      --accent-hover: #1557b0;
      --green: #1a7f37;
      --yellow: #bf8700;
      --red: #cf222e;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 14px;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 13px;
      line-height: 1.45;
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .title {
      font-size: 15px;
      font-weight: 700;
      margin: 0;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--accent);
    }
    .badge.ok { color: var(--green); border-color: color-mix(in srgb, var(--green) 45%, var(--border)); }
    .badge.warn { color: var(--yellow); border-color: color-mix(in srgb, var(--yellow) 45%, var(--border)); }
    .badge.err { color: var(--red); border-color: color-mix(in srgb, var(--red) 45%, var(--border)); }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tabs {
      display: flex;
      gap: 6px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }
    .tab-btn {
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-muted);
      border-radius: 7px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .tab-btn:hover { color: var(--text); background: var(--bg-card); }
    .tab-btn.active {
      color: var(--accent);
      background: var(--bg-card);
      border-color: var(--border);
    }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }

    .btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--bg-card);
      color: var(--text);
      border-radius: 7px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s ease, border-color 0.15s ease;
    }
    .btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); color: #fff; }
    .btn-danger { color: var(--red); border-color: color-mix(in srgb, var(--red) 45%, var(--border)); }
    .btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--red) 12%, transparent); color: var(--red); border-color: var(--red); }

    .banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius);
      border: 1px solid color-mix(in srgb, var(--yellow) 45%, var(--border));
      background: color-mix(in srgb, var(--yellow) 10%, var(--bg-card));
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .banner-text { font-size: 12px; }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    @media (max-width: 520px) {
      .kpi-grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px;
    }
    .kpi-label {
      font-size: 11px;
      color: var(--text-muted);
      margin-bottom: 4px;
    }
    .kpi-value {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .kpi-unit {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-muted);
      margin-left: 4px;
    }
    .progress-track {
      height: 7px;
      border-radius: 999px;
      background: var(--bg-subtle);
      margin-top: 8px;
      overflow: hidden;
    }
    .progress-bar {
      height: 100%;
      border-radius: 999px;
      transition: width 0.25s ease;
    }

    .section { margin-bottom: 12px; }
    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    .section-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .bar-list { display: flex; flex-direction: column; gap: 7px; }
    .bar-row {
      display: grid;
      grid-template-columns: 92px 1fr 78px;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }
    .bar-name { font-weight: 600; }
    .bar-track {
      height: 9px;
      border-radius: 999px;
      background: var(--bg-subtle);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--accent), color-mix(in srgb, var(--accent) 60%, var(--green)));
    }
    .bar-hours {
      text-align: right;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    .runtime-list { display: flex; flex-direction: column; gap: 8px; }
    .runtime-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--bg);
      border: 1px solid var(--border);
    }
    .runtime-meta {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .runtime-name {
      font-weight: 600;
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .runtime-sub { font-size: 11px; color: var(--text-muted); }
    .empty { color: var(--text-muted); font-size: 12px; padding: 6px 0; }
    .quick-actions { display: flex; flex-wrap: wrap; gap: 8px; }

    .form-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .field { display: flex; flex-direction: column; gap: 4px; }
    .field label { font-size: 12px; font-weight: 600; }
    .field-hint { font-size: 11px; color: var(--text-muted); }
    .input-row { display: flex; gap: 6px; align-items: center; }
    .input {
      width: 100%;
      padding: 7px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 12px;
    }
    .input:focus {
      outline: none;
      border-color: var(--accent);
    }

    .kv-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 520px) {
      .kv-grid { grid-template-columns: 1fr; }
    }
    .kv-box {
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--bg);
      border: 1px solid var(--border);
    }
    .kv-k { font-size: 11px; color: var(--text-muted); }
    .kv-v {
      font-size: 12px;
      font-weight: 600;
      margin-top: 2px;
      word-break: break-all;
    }

    .oauth-box {
      margin-top: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--bg);
      border: 1px dashed var(--accent);
      display: none;
      flex-direction: column;
      gap: 6px;
    }
    .oauth-box.visible { display: flex; }
    .oauth-url {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      color: var(--text-muted);
      word-break: break-all;
    }

    .status-bar {
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 7px;
      font-size: 12px;
      background: var(--bg-subtle);
      color: var(--text-muted);
      display: none;
    }
    .status-bar.visible { display: block; }
    .status-bar.error { color: var(--red); }
    .status-bar.success { color: var(--green); }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <h1 class="title">Colab Control</h1>
      <span id="authBadge" class="badge warn">检测登录状态...</span>
      <span id="tierBadge" class="badge">--</span>
      <span id="miniQuotaBadge" class="badge">剩余 -- CCU</span>
    </div>
    <div class="header-actions">
      <button id="refreshBtn" class="btn">刷新额度</button>
    </div>
  </div>

  <div class="tabs">
    <button class="tab-btn active" data-tab="overview">剩余额度与算力</button>
    <button class="tab-btn" data-tab="login">账号登录与设置</button>
  </div>

  <!-- Tab 1: 剩余额度与算力 -->
  <div id="tab-overview" class="tab-panel active">
    <div id="unauthBanner" class="banner" style="display:none">
      <div class="banner-text">尚未登录 Google Colab 账号，请先完成授权以查看实时 CCU 余额与管理 GPU/TPU 实例。</div>
      <button id="goLoginBtn" class="btn btn-primary">前往可视化登录</button>
    </div>

    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">剩余计算单元 (CCU)</div>
        <div class="kpi-value"><span id="balanceVal">--</span><span class="kpi-unit">CCU</span></div>
        <div class="progress-track"><div id="balanceBar" class="progress-bar" style="width:0%"></div></div>
      </div>
      <div class="card">
        <div class="kpi-label">当前消耗速率</div>
        <div class="kpi-value"><span id="rateVal">--</span><span class="kpi-unit">CU/h</span></div>
        <div id="etaText" class="kpi-label" style="margin-top:6px;margin-bottom:0">预计续航: --</div>
      </div>
      <div class="card">
        <div class="kpi-label">活跃实例数</div>
        <div class="kpi-value"><span id="activeVal">--</span><span class="kpi-unit">台</span></div>
        <div id="updatedText" class="kpi-label" style="margin-top:6px;margin-bottom:0">等待同步...</div>
      </div>
    </div>

    <div class="card section">
      <div class="section-header">
        <span class="section-title">各卡型预估可用时长</span>
        <span class="kpi-label" style="margin:0">按当前 CCU 余额折算</span>
      </div>
      <div id="cardBars" class="bar-list"></div>
    </div>

    <div class="card section">
      <div class="section-header">
        <span class="section-title">活跃运行时实例</span>
        <button id="stopAllBtn" class="btn btn-danger" style="display:none">一键清空全部</button>
      </div>
      <div id="runtimeList" class="runtime-list">
        <div class="empty">正在等待余额数据...</div>
      </div>
    </div>

    <div class="card">
      <div class="section-header">
        <span class="section-title">快捷启动算力</span>
      </div>
      <div class="quick-actions">
        <button class="btn btn-primary" data-accel="T4">启动 T4</button>
        <button class="btn btn-primary" data-accel="L4">启动 L4</button>
        <button class="btn" data-accel="A100">启动 A100</button>
        <button class="btn" data-accel="TPU_V5E1">启动 TPU v5e-1</button>
      </div>
    </div>
  </div>

  <!-- Tab 2: 账号登录与设置 -->
  <div id="tab-login" class="tab-panel">
    <div class="card section">
      <div class="section-header">
        <span class="section-title">当前账号与剩余额度</span>
        <div class="quick-actions">
          <button id="settingsRefreshBtn" class="btn">刷新额度</button>
          <button id="logoutBtn" class="btn btn-danger" style="display:none">退出登录</button>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv-box">
          <div class="kv-k">剩余算力额度 (CCU)</div>
          <div id="setQuotaVal" class="kv-v">--</div>
        </div>
        <div class="kv-box">
          <div class="kv-k">订阅套餐 / 消耗速率</div>
          <div id="setTierRateVal" class="kv-v">--</div>
        </div>
        <div class="kv-box">
          <div class="kv-k">Access Token 状态</div>
          <div id="setTokenVal" class="kv-v">未配置</div>
        </div>
        <div class="kv-box">
          <div class="kv-k">GCP Quota Project</div>
          <div id="setProjectVal" class="kv-v">未配置</div>
        </div>
        <div class="kv-box">
          <div class="kv-k">自动续期 (Refresh Token)</div>
          <div id="setRefreshVal" class="kv-v">未启用</div>
        </div>
        <div class="kv-box">
          <div class="kv-k">持久化存储位置</div>
          <div id="setPathVal" class="kv-v">--</div>
        </div>
      </div>
    </div>

    <div class="card section">
      <div class="section-header">
        <span class="section-title">方式一：浏览器 Google OAuth 一键登录（推荐，支持自动续期）</span>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="oauthClientId">Google OAuth Client ID（桌面应用类型）</label>
          <input id="oauthClientId" class="input" type="text" placeholder="例如 1234567890-xxxx.apps.googleusercontent.com" />
          <div class="field-hint">在 GCP Console → API 和服务 → 凭据 中创建「桌面应用」OAuth 2.0 客户端 ID，并启用 colaboratory.googleapis.com。</div>
        </div>
        <div class="field">
          <label for="oauthClientSecret">OAuth Client Secret（如桌面应用凭据包含则填写，可选）</label>
          <input id="oauthClientSecret" class="input" type="password" placeholder="可选，留空表示纯 PKCE" />
        </div>
        <div class="field">
          <label for="oauthProject">GCP Quota Project ID</label>
          <input id="oauthProject" class="input" type="text" placeholder="已启用 colaboratory.googleapis.com 的 GCP 项目 ID" />
        </div>
        <div class="quick-actions">
          <button id="startOAuthBtn" class="btn btn-primary">打开浏览器一键登录</button>
          <button id="checkOAuthBtn" class="btn" style="display:none">检查登录结果</button>
        </div>
      </div>
      <div id="oauthPendingBox" class="oauth-box">
        <div id="oauthPendingMsg" style="font-weight:600;font-size:12px;">正在等待浏览器完成 Google 授权...</div>
        <div id="oauthUrlText" class="oauth-url"></div>
        <div class="quick-actions">
          <button id="openOAuthLinkBtn" class="btn btn-primary">重新打开授权页</button>
          <button id="copyOAuthLinkBtn" class="btn">复制授权链接</button>
        </div>
      </div>
    </div>

    <div class="card section">
      <div class="section-header">
        <span class="section-title">方式二：从本机 gcloud CLI 一键导入</span>
      </div>
      <div class="field-hint" style="margin-bottom:8px;">若本机已安装 Google Cloud CLI 并登录，可直接一键读取当前账号的 Access Token 与默认项目 ID。</div>
      <div class="quick-actions">
        <button id="gcloudImportBtn" class="btn">从 gcloud 一键导入凭证</button>
      </div>
    </div>

    <div class="card">
      <div class="section-header">
        <span class="section-title">方式三：手动填入 Access Token 与 Quota Project</span>
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="manualToken">COLAB_ACCESS_TOKEN</label>
          <div class="input-row">
            <input id="manualToken" class="input" type="password" placeholder="粘贴携带 colaboratory scope 的 Bearer Token" />
            <button id="toggleTokenBtn" class="btn" type="button">显示</button>
          </div>
        </div>
        <div class="field">
          <label for="manualProject">COLAB_QUOTA_PROJECT</label>
          <input id="manualProject" class="input" type="text" placeholder="输入已启用 colaboratory.googleapis.com 的 GCP 项目 ID" />
        </div>
        <div class="quick-actions">
          <button id="saveManualBtn" class="btn btn-primary">保存并验证剩余额度</button>
        </div>
      </div>
    </div>
  </div>

  <div id="statusBar" class="status-bar"></div>

  <script>
    (function () {
      const CARD_RATES = ${JSON.stringify(CARD_RATES)};
      let rpcId = 1;
      const pending = new Map();
      let busy = false;
      let hostCapabilities = {};
      let oauthPollTimer = null;
      let latestAuthUrl = '';
      let hasReceivedToolResult = false;

      function postRpc(msg) {
        window.parent.postMessage(msg, '*');
      }

      function sendRequest(method, params) {
        const id = rpcId++;
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject });
          postRpc({ jsonrpc: '2.0', id, method, params });
        });
      }

      function sendNotification(method, params) {
        postRpc({ jsonrpc: '2.0', method, params });
      }

      function applyHostContext(ctx) {
        if (!ctx || typeof ctx !== 'object') return;
        if (ctx.theme === 'dark' || ctx.theme === 'light') {
          document.documentElement.setAttribute('data-theme', ctx.theme);
        }
        const vars = ctx.styles && ctx.styles.variables;
        if (vars && typeof vars === 'object') {
          for (const [key, val] of Object.entries(vars)) {
            if (key.startsWith('--') && typeof val === 'string') {
              document.documentElement.style.setProperty(key, val);
            }
          }
        }
      }

      function switchTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
        });
        document.querySelectorAll('.tab-panel').forEach((panel) => {
          panel.classList.toggle('active', panel.id === 'tab-' + tabName);
        });
        reportSize();
      }

      function setStatus(text, type) {
        const el = document.getElementById('statusBar');
        if (!text) {
          el.className = 'status-bar';
          el.textContent = '';
          reportSize();
          return;
        }
        el.className = 'status-bar visible' + (type ? ' ' + type : '');
        el.textContent = text;
        reportSize();
      }

      function setBusy(state) {
        busy = state;
        document.querySelectorAll('button').forEach((btn) => {
          if (btn.id === 'toggleTokenBtn' || btn.classList.contains('tab-btn')) return;
          btn.disabled = state;
        });
      }

      function escapeHtml(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function renderAuth(auth) {
        if (!auth || typeof auth !== 'object') return;
        const authed = Boolean(auth.authenticated);
        const authBadge = document.getElementById('authBadge');
        authBadge.textContent = authed ? (auth.isExpired ? 'Token 已过期' : '已登录') : '未登录';
        authBadge.className = 'badge ' + (authed ? (auth.isExpired ? 'warn' : 'ok') : 'err');

        document.getElementById('unauthBanner').style.display = authed ? 'none' : 'flex';
        document.getElementById('logoutBtn').style.display = authed ? 'inline-flex' : 'none';

        document.getElementById('setTokenVal').textContent = authed
          ? auth.maskedToken + ' (' + auth.tokenSource + ')'
          : '未配置';
        document.getElementById('setProjectVal').textContent = auth.quotaProject
          ? auth.quotaProject + ' (' + auth.projectSource + ')'
          : '未配置';
        document.getElementById('setRefreshVal').textContent = auth.hasRefreshToken
          ? '已启用' + (auth.expiresAt ? '（过期: ' + new Date(auth.expiresAt).toLocaleString() + '）' : '')
          : '未启用';
        document.getElementById('setPathVal').textContent = auth.authPath || '--';

        const clientIdInput = document.getElementById('oauthClientId');
        if (auth.oauthClientId && !clientIdInput.value) {
          clientIdInput.value = auth.oauthClientId;
        }
        const oauthProjInput = document.getElementById('oauthProject');
        const manualProjInput = document.getElementById('manualProject');
        if (auth.quotaProject) {
          if (!oauthProjInput.value) oauthProjInput.value = auth.quotaProject;
          if (!manualProjInput.value) manualProjInput.value = auth.quotaProject;
        }
      }

      function renderData(data) {
        if (!data || typeof data !== 'object') return;
        if (data.auth) {
          renderAuth(data.auth);
        }
        if (data.initialTab === 'login' || data.initialTab === 'overview') {
          switchTab(data.initialTab);
        }

        const hasBalanceFields =
          data.currentBalance !== undefined ||
          data.subscriptionTier !== undefined ||
          Array.isArray(data.runtimes);

        if (hasBalanceFields) {
          const balance = Number(data.currentBalance ?? 0);
          const rate = Number(data.consumptionRateHourly ?? 0);
          const runtimes = Array.isArray(data.runtimes) ? data.runtimes : [];
          const activeCount = Number(data.assignmentsCount ?? runtimes.length);
          const tier = data.subscriptionTier || 'Unknown';

          document.getElementById('tierBadge').textContent = tier;
          document.getElementById('miniQuotaBadge').textContent = '剩余 ' + balance.toFixed(2) + ' CCU';
          document.getElementById('balanceVal').textContent = balance.toFixed(2);
          document.getElementById('rateVal').textContent = rate.toFixed(2);
          document.getElementById('activeVal').textContent = String(activeCount);
          document.getElementById('setQuotaVal').textContent = balance.toFixed(2) + ' CCU';
          document.getElementById('setTierRateVal').textContent = tier + ' · ' + rate.toFixed(2) + ' CU/h';
          document.getElementById('updatedText').textContent = data.updatedAt
            ? '更新于 ' + new Date(data.updatedAt).toLocaleTimeString()
            : '已同步';

          const etaEl = document.getElementById('etaText');
          if (rate > 0 && balance > 0) {
            etaEl.textContent = '按当前速率续航约 ' + (balance / rate).toFixed(1) + ' 小时';
          } else {
            etaEl.textContent = rate > 0 ? '余额不足' : '当前无持续扣费';
          }

          const pct = Math.max(0, Math.min(100, (balance / 100) * 100));
          const bar = document.getElementById('balanceBar');
          bar.style.width = pct.toFixed(1) + '%';
          bar.style.background = balance < 5 ? 'var(--red)' : balance < 20 ? 'var(--yellow)' : 'var(--green)';

          const estimates = Array.isArray(data.estimatedHours) && data.estimatedHours.length
            ? data.estimatedHours
            : CARD_RATES.map((c) => ({
                id: c.id,
                label: c.label,
                rate: c.rate,
                hours: balance > 0 ? Number((balance / c.rate).toFixed(1)) : 0,
              }));

          const maxHours = Math.max(1, ...estimates.map((e) => Number(e.hours || 0)));
          const barsEl = document.getElementById('cardBars');
          barsEl.innerHTML = estimates.map((item) => {
            const hrs = Number(item.hours || 0);
            const w = Math.max(2, Math.min(100, (hrs / maxHours) * 100));
            return (
              '<div class="bar-row">' +
                '<span class="bar-name">' + escapeHtml(item.label) + '</span>' +
                '<div class="bar-track"><div class="bar-fill" style="width:' + w.toFixed(1) + '%"></div></div>' +
                '<span class="bar-hours">' + hrs.toFixed(1) + ' h</span>' +
              '</div>'
            );
          }).join('');

          const stopAllBtn = document.getElementById('stopAllBtn');
          stopAllBtn.style.display = runtimes.length > 0 ? 'inline-flex' : 'none';

          const listEl = document.getElementById('runtimeList');
          if (runtimes.length === 0) {
            listEl.innerHTML = '<div class="empty">当前没有活跃的 Colab 运行时实例。</div>';
          } else {
            listEl.innerHTML = runtimes.map((rt) => {
              const id = rt.name || rt.id || rt.runtime || 'unknown';
              const accel = rt.accelerator || rt.acceleratorType || 'CPU';
              const state = rt.state || 'RUNNING';
              return (
                '<div class="runtime-item">' +
                  '<div class="runtime-meta">' +
                    '<div class="runtime-name" title="' + escapeHtml(id) + '">' + escapeHtml(id) + '</div>' +
                    '<div class="runtime-sub">' + escapeHtml(accel) + ' · ' + escapeHtml(state) + '</div>' +
                  '</div>' +
                  '<button class="btn btn-danger" data-stop="' + escapeHtml(id) + '">释放销毁</button>' +
                '</div>'
              );
            }).join('');
          }
        }

        if (data.warning) {
          setStatus(data.warning, 'error');
        }
        reportSize();
      }

      async function callTool(name, args, { silent = false } = {}) {
        if (busy && !silent) return null;
        if (!silent) {
          setBusy(true);
          setStatus('正在执行 ' + name + ' ...');
        }
        try {
          const res = await sendRequest('tools/call', { name, arguments: args || {} });
          if (res && res.isError) {
            const msg = (res.content && res.content[0] && res.content[0].text) || '调用失败';
            if (!silent) setStatus(msg, 'error');
            return res;
          }
          if (res && res.structuredContent) {
            renderData(res.structuredContent);
          }
          if (!silent) setStatus('操作已完成', 'success');
          return res;
        } catch (err) {
          if (!silent) {
            setStatus('调用失败: ' + (err && err.message ? err.message : String(err)), 'error');
          }
          return null;
        } finally {
          if (!silent) setBusy(false);
        }
      }

      async function openExternalUrl(url) {
        if (!url) return;
        try {
          if (hostCapabilities && hostCapabilities.openLinks) {
            await sendRequest('ui/open-link', { url });
            return;
          }
        } catch {
          // 回退到 window.open
        }
        window.open(url, '_blank', 'noopener,noreferrer');
      }

      function stopOAuthPolling() {
        if (oauthPollTimer) {
          clearInterval(oauthPollTimer);
          oauthPollTimer = null;
        }
      }

      async function pollOAuthStatusOnce() {
        const res = await callTool('colab_ui_oauth_status', {}, { silent: true });
        const sc = res && res.structuredContent;
        if (!sc || !sc.oauth) return;
        const st = sc.oauth.status;
        if (st === 'success') {
          stopOAuthPolling();
          document.getElementById('oauthPendingBox').classList.remove('visible');
          document.getElementById('checkOAuthBtn').style.display = 'none';
          setStatus('Google OAuth 登录成功，已自动刷新最新剩余额度！', 'success');
          switchTab('overview');
        } else if (st === 'error') {
          stopOAuthPolling();
          document.getElementById('oauthPendingMsg').textContent = sc.oauth.error || 'OAuth 授权失败';
          setStatus(sc.oauth.error || 'OAuth 授权失败', 'error');
        }
      }

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
      });

      document.getElementById('goLoginBtn').addEventListener('click', () => switchTab('login'));

      async function refreshAll() {
        await callTool('colab_ui_get_state', {});
      }
      document.getElementById('refreshBtn').addEventListener('click', refreshAll);
      document.getElementById('settingsRefreshBtn').addEventListener('click', refreshAll);

      document.getElementById('stopAllBtn').addEventListener('click', () => {
        callTool('colab_stop_runtime', { stop_all: true });
      });

      document.querySelectorAll('[data-accel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const accelerator = btn.getAttribute('data-accel');
          await callTool('colab_create_runtime', { accelerator });
          await callTool('colab_ui_get_state', {});
        });
      });

      document.getElementById('runtimeList').addEventListener('click', (e) => {
        const target = e.target.closest('[data-stop]');
        if (!target) return;
        const runtime = target.getAttribute('data-stop');
        callTool('colab_stop_runtime', { runtime });
      });

      document.getElementById('toggleTokenBtn').addEventListener('click', () => {
        const input = document.getElementById('manualToken');
        const btn = document.getElementById('toggleTokenBtn');
        if (input.type === 'password') {
          input.type = 'text';
          btn.textContent = '隐藏';
        } else {
          input.type = 'password';
          btn.textContent = '显示';
        }
      });

      document.getElementById('saveManualBtn').addEventListener('click', async () => {
        const access_token = document.getElementById('manualToken').value.trim();
        const quota_project = document.getElementById('manualProject').value.trim();
        if (!access_token && !quota_project) {
          setStatus('请至少填入 Access Token 或 Quota Project', 'error');
          return;
        }
        const res = await callTool('colab_set_credentials', {
          ...(access_token ? { access_token } : {}),
          ...(quota_project ? { quota_project } : {}),
        });
        if (res && !res.isError) {
          document.getElementById('manualToken').value = '';
          await callTool('colab_ui_get_state', {});
        }
      });

      document.getElementById('gcloudImportBtn').addEventListener('click', async () => {
        const quota_project =
          document.getElementById('manualProject').value.trim() ||
          document.getElementById('oauthProject').value.trim();
        const res = await callTool('colab_ui_gcloud_login', {
          ...(quota_project ? { quota_project } : {}),
        });
        if (res && !res.isError) {
          await callTool('colab_ui_get_state', {});
        }
      });

      document.getElementById('logoutBtn').addEventListener('click', async () => {
        stopOAuthPolling();
        await callTool('colab_ui_clear_credentials', {});
        await callTool('colab_ui_get_state', {});
      });

      document.getElementById('startOAuthBtn').addEventListener('click', async () => {
        const client_id = document.getElementById('oauthClientId').value.trim();
        const client_secret = document.getElementById('oauthClientSecret').value.trim();
        const quota_project = document.getElementById('oauthProject').value.trim();
        const res = await callTool('colab_ui_oauth_start', {
          client_id,
          ...(client_secret ? { client_secret } : {}),
          ...(quota_project ? { quota_project } : {}),
        });
        const sc = res && res.structuredContent;
        if (res && !res.isError && sc && sc.authUrl) {
          latestAuthUrl = sc.authUrl;
          document.getElementById('oauthUrlText').textContent = sc.authUrl;
          document.getElementById('oauthPendingMsg').textContent = '已启动本地回调服务，请在浏览器中完成 Google 账号授权...';
          document.getElementById('oauthPendingBox').classList.add('visible');
          document.getElementById('checkOAuthBtn').style.display = 'inline-flex';
          await openExternalUrl(sc.authUrl);
          stopOAuthPolling();
          oauthPollTimer = setInterval(pollOAuthStatusOnce, 2000);
          reportSize();
        }
      });

      document.getElementById('checkOAuthBtn').addEventListener('click', pollOAuthStatusOnce);
      document.getElementById('openOAuthLinkBtn').addEventListener('click', () => openExternalUrl(latestAuthUrl));
      document.getElementById('copyOAuthLinkBtn').addEventListener('click', async () => {
        if (!latestAuthUrl) return;
        try {
          await navigator.clipboard.writeText(latestAuthUrl);
          setStatus('授权链接已复制到剪贴板，请粘贴到浏览器打开。', 'success');
        } catch {
          setStatus('复制失败，请手动选中上方链接复制。', 'error');
        }
      });

      window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;

        if (msg.id !== undefined && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message || 'RPC Error'));
          else resolve(msg.result);
          return;
        }

        if (msg.method === 'ping' && msg.id !== undefined) {
          postRpc({ jsonrpc: '2.0', id: msg.id, result: {} });
          return;
        }

        if (msg.method === 'ui/notifications/host-context-changed') {
          applyHostContext(msg.params);
          return;
        }

        if (msg.method === 'ui/notifications/tool-result') {
          hasReceivedToolResult = true;
          const payload = msg.params && (msg.params.structuredContent || (msg.params.result && msg.params.result.structuredContent));
          if (payload) renderData(payload);
        }
      });

      function reportSize() {
        const rect = document.documentElement.getBoundingClientRect();
        sendNotification('ui/notifications/size-changed', {
          width: Math.ceil(rect.width),
          height: Math.ceil(document.body.scrollHeight + 4),
        });
      }

      const ro = new ResizeObserver(() => reportSize());
      ro.observe(document.body);

      sendRequest('ui/initialize', {
        protocolVersion: '2026-01-26',
        appInfo: { name: 'colab-control-dashboard', version: '1.1.0' },
        appCapabilities: {},
      })
        .then((res) => {
          if (res && res.hostCapabilities) hostCapabilities = res.hostCapabilities;
          if (res && res.hostContext) applyHostContext(res.hostContext);
          sendNotification('ui/notifications/initialized', {});
          reportSize();
          setTimeout(() => {
            if (!hasReceivedToolResult) {
              callTool('colab_ui_get_state', {}, { silent: true });
            }
          }, 250);
        })
        .catch(() => {
          // 独立预览模式忽略握手失败
        });
    })();
  </script>
</body>
</html>`;
}
