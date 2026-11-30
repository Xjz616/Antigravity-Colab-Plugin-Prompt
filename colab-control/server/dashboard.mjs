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
  <title>Colab Control · 算力控制中心</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: var(--color-background-primary, #ffffff);
      --bg-card: var(--color-background-secondary, #f8fafc);
      --bg-subtle: var(--color-background-tertiary, #eef2f6);
      --text: var(--color-text-primary, #1f2328);
      --text-muted: var(--color-text-secondary, #59636e);
      --border: var(--color-border-primary, #d0d7de);
      --accent: #1a73e8;
      --accent-hover: #1557b0;
      --green: #1a7f37;
      --yellow: #bf8700;
      --red: #cf222e;
      --font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      --radius: 12px;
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
      --bg-card: var(--color-background-secondary, #f8fafc);
      --bg-subtle: var(--color-background-tertiary, #eef2f6);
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
      padding: 16px;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 13px;
      line-height: 1.5;
    }

    .app-shell {
      max-width: 880px;
      margin: 0 auto;
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-icon {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: linear-gradient(135deg, #F9AB00, #E37400);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-weight: 800;
      font-size: 14px;
      flex-shrink: 0;
      box-shadow: 0 2px 6px rgba(227, 116, 0, 0.28);
    }
    .brand-title {
      font-size: 15px;
      font-weight: 700;
      margin: 0;
    }
    .brand-sub {
      font-size: 12px;
      color: var(--text-muted);
      margin: 0;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--text-muted);
    }
    .badge.ok { color: var(--green); border-color: color-mix(in srgb, var(--green) 45%, var(--border)); }
    .badge.warn { color: var(--yellow); border-color: color-mix(in srgb, var(--yellow) 45%, var(--border)); }
    .badge.err { color: var(--red); border-color: color-mix(in srgb, var(--red) 45%, var(--border)); }

    .tabs {
      display: flex;
      gap: 6px;
      margin-bottom: 14px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }
    .tab-btn {
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-muted);
      border-radius: 8px;
      padding: 6px 14px;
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

    .card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .card-title {
      font-size: 14px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.15s ease, opacity 0.15s ease;
    }
    .btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); color: #fff; }
    .btn-danger { color: var(--red); border-color: color-mix(in srgb, var(--red) 45%, var(--border)); }
    .btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--red) 10%, transparent); color: var(--red); border-color: var(--red); }

    .hint {
      font-size: 12px;
      color: var(--text-muted);
      margin: 0 0 10px 0;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    @media (max-width: 560px) {
      .kpi-grid { grid-template-columns: 1fr; }
    }
    .kpi-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 10px 12px;
    }
    .kpi-label {
      font-size: 11px;
      color: var(--text-muted);
      margin-bottom: 3px;
    }
    .kpi-value {
      font-size: 21px;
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
      margin-top: 7px;
      overflow: hidden;
    }
    .progress-bar {
      height: 100%;
      border-radius: 999px;
      transition: width 0.25s ease;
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
      height: 8px;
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

    .kv-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 560px) {
      .kv-grid { grid-template-columns: 1fr; }
    }
    .kv-item {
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
      margin-top: 12px;
      padding: 12px;
      border-radius: 9px;
      background: var(--bg);
      border: 1px dashed var(--accent);
      display: none;
      flex-direction: column;
      gap: 8px;
    }
    .oauth-box.visible { display: flex; }
    .oauth-url {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      color: var(--text-muted);
      word-break: break-all;
    }
    .input-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .input {
      flex: 1;
      min-width: 220px;
      padding: 6px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg-card);
      color: var(--text);
      font-family: var(--font);
      font-size: 12px;
    }
    .input:focus { outline: none; border-color: var(--accent); }

    .runtime-list { display: flex; flex-direction: column; gap: 8px; }
    .runtime-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border-radius: 8px;
      background: var(--bg);
      border: 1px solid var(--border);
    }
    .runtime-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .runtime-name { font-weight: 600; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .runtime-sub { font-size: 11px; color: var(--text-muted); }
    .empty { color: var(--text-muted); font-size: 12px; padding: 6px 0; }

    .status-bar {
      margin-top: 8px;
      padding: 8px 12px;
      border-radius: 8px;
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
  <div class="app-shell">
    <header class="header">
      <div class="brand">
        <div class="brand-icon">Co</div>
        <div>
          <h1 class="brand-title">Colab Control · 算力控制中心</h1>
          <p class="brand-sub">零配置 OAuth 授权、实时 CCU 余额监控与 GPU/TPU 调度</p>
        </div>
      </div>
      <div class="btn-row">
        <span id="tierBadge" class="badge">--</span>
        <span id="authBadge" class="badge warn">检测中…</span>
      </div>
    </header>

    <nav class="tabs" role="tablist">
      <button class="tab-btn active" data-tab="overview" role="tab">额度与授权</button>
      <button class="tab-btn" data-tab="runtimes" role="tab">实例与算力</button>
    </nav>

    <!-- Tab 1: 额度与授权（默认首屏） -->
    <section id="tab-overview" class="tab-panel active">
      <div class="card">
        <div class="card-header">
          <div class="card-title">
            <span>账号与剩余额度</span>
          </div>
          <button id="refreshBtn" class="btn">刷新额度</button>
        </div>
        <p id="quotaHint" class="hint">
          点击下方「1. 发起 Google 授权」完成登录，授权后自动展示实时 CCU 余额与各卡型可用时长。
        </p>

        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">剩余计算单元 (CCU)</div>
            <div class="kpi-value"><span id="balanceVal">--</span><span class="kpi-unit">CCU</span></div>
            <div class="progress-track"><div id="balanceBar" class="progress-bar" style="width:0%"></div></div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">当前消耗速率</div>
            <div class="kpi-value"><span id="rateVal">--</span><span class="kpi-unit">CU/h</span></div>
            <div id="etaText" class="kpi-label" style="margin-top:6px;margin-bottom:0">预计续航: --</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">活跃实例数</div>
            <div class="kpi-value"><span id="activeVal">--</span><span class="kpi-unit">台</span></div>
            <div id="updatedText" class="kpi-label" style="margin-top:6px;margin-bottom:0">等待同步…</div>
          </div>
        </div>

        <div id="cardBars" class="bar-list"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>Google 账号授权</span></div>
          <div class="btn-row">
            <button id="startOAuthBtn" class="btn btn-primary">1. 发起 Google 授权</button>
            <button id="authManageBtn" class="btn">授权管理</button>
            <button id="logoutBtn" class="btn btn-danger" style="display:none">退出登录</button>
          </div>
        </div>
        <p class="hint">
          点击「1. 发起 Google 授权」在浏览器中登录 Google 账号并同意授权，完成后自动回调保存凭证并支持无感续期，无需填写 Client ID、Token 或 GCP 项目 ID。
        </p>

        <div class="kv-grid">
          <div class="kv-item">
            <div class="kv-k">Google 账号</div>
            <div id="setEmailVal" class="kv-v">未授权</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">Access Token 状态</div>
            <div id="setTokenVal" class="kv-v">未配置</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">自动续期 (Refresh Token)</div>
            <div id="setRefreshVal" class="kv-v">未启用</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">持久化存储路径</div>
            <div id="setPathVal" class="kv-v">--</div>
          </div>
        </div>

        <div id="oauthPendingBox" class="oauth-box">
          <div id="oauthPendingMsg" style="font-weight:600;font-size:12px;">
            已发起授权请求，请在打开的浏览器窗口中登录 Google 并点击允许…
          </div>
          <div id="oauthUrlText" class="oauth-url"></div>
          <div class="btn-row">
            <button id="openOAuthLinkBtn" class="btn btn-primary">再次打开授权页</button>
            <button id="copyOAuthLinkBtn" class="btn">复制授权链接</button>
            <button id="checkOAuthBtn" class="btn">检查登录结果</button>
          </div>
          <div class="input-row">
            <input id="manualCodeInput" class="input" type="text" placeholder="若浏览器未自动跳转，可粘贴跳转地址栏 URL 或 code" />
            <button id="submitCodeBtn" class="btn">提交完成授权</button>
          </div>
        </div>
      </div>
    </section>

    <!-- Tab 2: 实例与算力 -->
    <section id="tab-runtimes" class="tab-panel">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>活跃运行时实例</span></div>
          <div class="btn-row">
            <button id="refreshRuntimesBtn" class="btn">刷新列表</button>
            <button id="stopAllBtn" class="btn btn-danger" style="display:none">一键清空全部</button>
          </div>
        </div>
        <div id="runtimeList" class="runtime-list">
          <div class="empty">正在读取活跃运行时…</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>快捷启动算力</span></div>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" data-accel="T4">启动 T4</button>
          <button class="btn btn-primary" data-accel="L4">启动 L4</button>
          <button class="btn" data-accel="A100">启动 A100</button>
          <button class="btn" data-accel="TPU_V5E1">启动 TPU v5e-1</button>
        </div>
      </div>
    </section>

    <div id="statusBar" class="status-bar"></div>
  </div>

  <script>
    (function () {
      const CARD_RATES = ${JSON.stringify(CARD_RATES)};
      let rpcId = 1;
      const pending = new Map();
      let busy = false;
      let oauthPollTimer = null;
      let latestAuthUrl = '';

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
        const target = tabName === 'runtimes' ? 'runtimes' : 'overview';
        document.querySelectorAll('.tab-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.getAttribute('data-tab') === target);
        });
        document.querySelectorAll('.tab-panel').forEach((panel) => {
          panel.classList.toggle('active', panel.id === 'tab-' + target);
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
          if (btn.classList.contains('tab-btn')) return;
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
        if (authed) {
          authBadge.textContent = auth.email || (auth.isExpired ? 'Token 待续期' : '已授权');
          authBadge.className = 'badge ' + (auth.isExpired && !auth.hasRefreshToken ? 'warn' : 'ok');
        } else {
          authBadge.textContent = '未授权';
          authBadge.className = 'badge warn';
        }

        document.getElementById('quotaHint').style.display = authed ? 'none' : 'block';
        document.getElementById('logoutBtn').style.display = authed ? 'inline-flex' : 'none';

        document.getElementById('setEmailVal').textContent = auth.email || (authed ? '已授权账号' : '未授权');
        document.getElementById('setTokenVal').textContent = authed ? auth.maskedToken : '未配置';
        document.getElementById('setRefreshVal').textContent = auth.hasRefreshToken
          ? '已启用' + (auth.expiresAt ? '（过期: ' + new Date(auth.expiresAt).toLocaleString() + '）' : '')
          : '未启用';
        document.getElementById('setPathVal').textContent = auth.authPath || '--';
      }

      function renderData(data) {
        if (!data || typeof data !== 'object') return;
        if (data.auth) {
          renderAuth(data.auth);
        }
        if (data.initialTab === 'runtimes') {
          switchTab('runtimes');
        } else if (data.initialTab === 'overview' || data.initialTab === 'login') {
          switchTab('overview');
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
          const tier = data.subscriptionTier || 'Free';

          document.getElementById('tierBadge').textContent = tier;
          document.getElementById('balanceVal').textContent = balance.toFixed(2);
          document.getElementById('rateVal').textContent = rate.toFixed(2);
          document.getElementById('activeVal').textContent = String(activeCount);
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
              const id = rt.endpoint || rt.name || rt.id || 'unknown';
              const accel = rt.accelerator || 'CPU';
              const shape = rt.machineShape === 1 ? 'High-RAM' : 'Standard';
              return (
                '<div class="runtime-item">' +
                  '<div class="runtime-meta">' +
                    '<div class="runtime-name" title="' + escapeHtml(id) + '">' + escapeHtml(id) + '</div>' +
                    '<div class="runtime-sub">' + escapeHtml(accel) + ' · ' + escapeHtml(shape) + '</div>' +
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
          setStatus('正在执行 ' + name + ' …');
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
          await sendRequest('ui/open-link', { url });
          return;
        } catch {
          // 降级使用 window.open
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
          document.getElementById('manualCodeInput').value = '';
          setStatus('Google 授权成功，已自动刷新最新剩余额度！', 'success');
        } else if (st === 'error') {
          stopOAuthPolling();
          document.getElementById('oauthPendingMsg').textContent = sc.oauth.error || 'OAuth 授权失败';
          setStatus(sc.oauth.error || 'OAuth 授权失败', 'error');
        }
      }

      async function startZeroConfigOAuth() {
        const res = await callTool('colab_ui_oauth_start', {});
        const sc = res && res.structuredContent;
        if (res && !res.isError && sc && sc.authUrl) {
          latestAuthUrl = sc.authUrl;
          document.getElementById('oauthUrlText').textContent = sc.authUrl;
          document.getElementById('oauthPendingMsg').textContent =
            '已拉起默认浏览器，请在网页中登录 Google 账号并点击允许…';
          document.getElementById('oauthPendingBox').classList.add('visible');
          await openExternalUrl(sc.authUrl);
          stopOAuthPolling();
          oauthPollTimer = setInterval(pollOAuthStatusOnce, 2000);
          reportSize();
        }
      }

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
      });

      document.getElementById('startOAuthBtn').addEventListener('click', startZeroConfigOAuth);
      document.getElementById('authManageBtn').addEventListener('click', () => {
        openExternalUrl('https://myaccount.google.com/permissions');
      });

      async function refreshAll() {
        await callTool('colab_ui_get_state', {});
      }
      document.getElementById('refreshBtn').addEventListener('click', refreshAll);
      document.getElementById('refreshRuntimesBtn').addEventListener('click', refreshAll);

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

      document.getElementById('logoutBtn').addEventListener('click', async () => {
        stopOAuthPolling();
        document.getElementById('oauthPendingBox').classList.remove('visible');
        await callTool('colab_ui_logout', {});
      });

      document.getElementById('checkOAuthBtn').addEventListener('click', pollOAuthStatusOnce);
      document.getElementById('openOAuthLinkBtn').addEventListener('click', () => openExternalUrl(latestAuthUrl));
      document.getElementById('copyOAuthLinkBtn').addEventListener('click', async () => {
        if (!latestAuthUrl) return;
        try {
          await navigator.clipboard.writeText(latestAuthUrl);
          setStatus('授权链接已复制到剪贴板。', 'success');
        } catch {
          setStatus('复制失败，请手动选中上方链接复制。', 'error');
        }
      });

      document.getElementById('submitCodeBtn').addEventListener('click', async () => {
        const codeOrUrl = document.getElementById('manualCodeInput').value.trim();
        if (!codeOrUrl) {
          setStatus('请先粘贴跳转后的完整 URL 或 code', 'error');
          return;
        }
        const res = await callTool('colab_ui_oauth_complete', { code_or_url: codeOrUrl });
        if (res && !res.isError) {
          stopOAuthPolling();
          document.getElementById('oauthPendingBox').classList.remove('visible');
          document.getElementById('manualCodeInput').value = '';
          setStatus('授权已完成，已刷新最新剩余额度！', 'success');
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
        appInfo: { name: 'colab-control-dashboard', version: '2.1.0' },
        appCapabilities: {},
      })
        .then((res) => {
          if (res && res.hostContext) applyHostContext(res.hostContext);
          sendNotification('ui/notifications/initialized', {});
          reportSize();
          callTool('colab_ui_get_state', {}, { silent: true });
        })
        .catch(() => {
          // 独立预览模式忽略握手失败
        });
    })();
  </script>
</body>
</html>`;
}
