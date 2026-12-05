export const DASHBOARD_URI = 'ui://colab-control/dashboard';
export const DASHBOARD_MIME_TYPE = 'text/html;profile=mcp-app';

export function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Colab Control · 官方 API 算力控制中心</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: var(--color-background-primary, #ffffff);
      --bg-card: var(--color-background-secondary, #f8fafc);
      --bg-subtle: var(--color-background-tertiary, #eef2f6);
      --text: var(--color-text-primary, #1f2328);
      --text-muted: var(--color-text-secondary, #59636e);
      --border: var(--color-border-primary, #d0d7de);
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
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
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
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

    .app-shell { max-width: 880px; margin: 0 auto; }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-icon {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: linear-gradient(135deg, #2563eb, #0f766e);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-weight: 800;
      font-size: 13px;
      flex-shrink: 0;
    }
    .brand-title { font-size: 15px; font-weight: 700; margin: 0; }
    .brand-sub { font-size: 12px; color: var(--text-muted); margin: 0; }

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
    .tab-btn.active { color: var(--accent); background: var(--bg-card); border-color: var(--border); }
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
    .card-title { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
    .btn-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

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

    .hint { font-size: 12px; color: var(--text-muted); margin: 0 0 10px 0; }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    @media (max-width: 560px) { .kpi-grid { grid-template-columns: 1fr; } }
    .kpi-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 10px 12px;
    }
    .kpi-label { font-size: 11px; color: var(--text-muted); margin-bottom: 3px; }
    .kpi-value { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .kpi-unit { font-size: 12px; font-weight: 500; color: var(--text-muted); margin-left: 4px; }

    .spec-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 9px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--bg);
    }
    .chip.eligible { color: var(--green); border-color: color-mix(in srgb, var(--green) 40%, var(--border)); }
    .chip.ineligible { color: var(--text-muted); opacity: 0.65; }

    .kv-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 560px) { .kv-grid { grid-template-columns: 1fr; } }
    .kv-item {
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--bg);
      border: 1px solid var(--border);
    }
    .kv-k { font-size: 11px; color: var(--text-muted); }
    .kv-v { font-size: 12px; font-weight: 600; margin-top: 2px; word-break: break-all; }

    .form-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
      margin-bottom: 10px;
    }
    .field label { display: block; font-size: 11px; color: var(--text-muted); margin-bottom: 4px; }
    .input {
      width: 100%;
      padding: 6px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 12px;
    }
    .input:focus { outline: none; border-color: var(--accent); }
    .input-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .input-row .input { flex: 1; min-width: 220px; }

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

    .footer-note {
      margin-top: 10px;
      font-size: 11px;
      color: var(--text-muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="header">
      <div class="brand">
        <div class="brand-icon">CC</div>
        <div>
          <h1 class="brand-title">Colab Control · 算力控制中心</h1>
          <p class="brand-sub">基于官方 colaboratory.googleapis.com REST API 与用户自有 OAuth 2.0</p>
        </div>
      </div>
      <div class="btn-row">
        <span id="tierBadge" class="badge">--</span>
        <span id="authBadge" class="badge warn">检测中…</span>
      </div>
    </header>

    <nav class="tabs" role="tablist">
      <button class="tab-btn active" data-tab="overview" role="tab">状态与授权</button>
      <button class="tab-btn" data-tab="runtimes" role="tab">实例与算力</button>
    </nav>

    <!-- Tab 1: 状态与授权 -->
    <section id="tab-overview" class="tab-panel active">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>订阅与可用硬件规格</span></div>
          <div class="btn-row">
            <button id="openColabQuotaBtn" class="btn">在 Colab 网页查看 CCU 余额</button>
            <button id="refreshBtn" class="btn">刷新状态</button>
          </div>
        </div>
        <p id="statusHint" class="hint">
          请先配置您自己的 GCP Desktop OAuth 凭据（或在终端通过官方 google-colab-cli 登录），授权后自动加载订阅等级、可用加速器与活跃实例。
        </p>

        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">Colab 订阅等级</div>
            <div class="kpi-value"><span id="tierVal">--</span></div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">可用加速器规格</div>
            <div class="kpi-value"><span id="eligibleCountVal">--</span><span class="kpi-unit">项</span></div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">活跃运行时</div>
            <div class="kpi-value"><span id="activeVal">--</span><span class="kpi-unit">台</span></div>
            <div id="updatedText" class="kpi-label" style="margin-top:4px;margin-bottom:0">等待同步…</div>
          </div>
        </div>

        <div id="specChips" class="spec-chips"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>1. 自有 GCP OAuth 2.0 凭据配置</span></div>
          <span id="oauthCfgBadge" class="badge warn">未配置</span>
        </div>
        <p class="hint">
          本插件不内置任何第三方或官方扩展密钥。请在您自己的 Google Cloud 项目中启用 <code>colaboratory.googleapis.com</code> 并创建桌面端 OAuth 凭据后填入下方（仅保存在本地插件数据目录，权限 0600）。
        </p>
        <div class="form-grid">
          <div class="field">
            <label for="cfgClientId">OAuth Client ID</label>
            <input id="cfgClientId" class="input" type="text" placeholder="xxxx.apps.googleusercontent.com" />
          </div>
          <div class="field">
            <label for="cfgClientSecret">OAuth Client Secret</label>
            <input id="cfgClientSecret" class="input" type="password" placeholder="GOCSPX-..." />
          </div>
          <div class="field">
            <label for="cfgQuotaProject">GCP Quota Project ID（推荐填写，对应 x-goog-user-project）</label>
            <input id="cfgQuotaProject" class="input" type="text" placeholder="my-gcp-project-id" />
          </div>
        </div>
        <div class="btn-row">
          <button id="saveOAuthCfgBtn" class="btn btn-primary">保存 OAuth 凭据</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><span>2. Google 账号授权</span></div>
          <div class="btn-row">
            <button id="startOAuthBtn" class="btn btn-primary">发起 Google 授权</button>
            <button id="logoutBtn" class="btn btn-danger" style="display:none">退出登录</button>
          </div>
        </div>
        <p class="hint">
          支持两种合规方式：点击「发起 Google 授权」使用上述自有 GCP 凭据登录，或在终端执行官方 <code>google-colab-cli</code> 登录（自动只读复用 <code>~/.config/colab-cli/token.json</code>）。
        </p>

        <div class="kv-grid">
          <div class="kv-item">
            <div class="kv-k">Google 账号 / 来源</div>
            <div id="setEmailVal" class="kv-v">未授权</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">Access Token 状态</div>
            <div id="setTokenVal" class="kv-v">未配置</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">Quota Project</div>
            <div id="setQuotaVal" class="kv-v">未设置</div>
          </div>
          <div class="kv-item">
            <div class="kv-k">凭据文件路径</div>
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
          <button class="btn" data-accel="CPU">启动 CPU</button>
          <button class="btn btn-primary" data-accel="T4">启动 T4</button>
          <button class="btn btn-primary" data-accel="L4">启动 L4</button>
          <button class="btn" data-accel="A100">启动 A100</button>
          <button class="btn" data-accel="TPU_V5E1">启动 TPU v5e-1</button>
        </div>
      </div>
    </section>

    <div id="statusBar" class="status-bar"></div>
    <div class="footer-note">
      独立第三方工具，与 Google 无官方关联 · 仅调用官方 colaboratory.googleapis.com API · 使用请遵守 Google Colab 服务条款与 FAQ
    </div>
  </div>

  <script>
    (function () {
      let rpcId = 1;
      const pending = new Map();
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
          const srcLabel = auth.authSource === 'colab-cli' ? ' (CLI)' : '';
          authBadge.textContent = (auth.email || '已授权') + srcLabel;
          authBadge.className = 'badge ' + (auth.isExpired && !auth.hasRefreshToken ? 'warn' : 'ok');
        } else {
          authBadge.textContent = '未授权';
          authBadge.className = 'badge warn';
        }

        const cfgBadge = document.getElementById('oauthCfgBadge');
        if (auth.oauthConfigured) {
          cfgBadge.textContent = '已配置 (' + (auth.oauthClientIdMasked || 'OK') + ')';
          cfgBadge.className = 'badge ok';
        } else if (auth.authSource === 'colab-cli') {
          cfgBadge.textContent = '使用 colab-cli 令牌';
          cfgBadge.className = 'badge ok';
        } else {
          cfgBadge.textContent = '未配置';
          cfgBadge.className = 'badge warn';
        }

        document.getElementById('statusHint').style.display = authed ? 'none' : 'block';
        document.getElementById('logoutBtn').style.display =
          authed && auth.authSource === 'plugin-oauth' ? 'inline-flex' : 'none';

        const sourceText =
          auth.authSource === 'colab-cli'
            ? '官方 colab-cli 只读复用'
            : auth.authSource === 'plugin-oauth'
              ? '自有 GCP OAuth 2.0'
              : '未授权';
        document.getElementById('setEmailVal').textContent =
          (auth.email ? auth.email + ' · ' : '') + sourceText;
        document.getElementById('setTokenVal').textContent = authed ? auth.maskedToken : '未配置';
        document.getElementById('setQuotaVal').textContent = auth.quotaProject || '未设置';
        document.getElementById('setPathVal').textContent = auth.authPath || '--';

        const quotaInput = document.getElementById('cfgQuotaProject');
        if (!quotaInput.value && auth.quotaProject) {
          quotaInput.value = auth.quotaProject;
        }
      }

      function renderData(data) {
        if (!data || typeof data !== 'object') return;
        if (data.auth) renderAuth(data.auth);
        if (data.initialTab === 'runtimes') switchTab('runtimes');
        else if (data.initialTab === 'overview' || data.initialTab === 'login') switchTab('overview');

        const tier = data.subscriptionTier || '--';
        document.getElementById('tierBadge').textContent = tier;
        document.getElementById('tierVal').textContent = tier;

        const specs = Array.isArray(data.runtimeSpecs) ? data.runtimeSpecs : [];
        const eligible = specs.filter((s) => s.eligible);
        document.getElementById('eligibleCountVal').textContent =
          specs.length > 0 ? String(eligible.length) : '--';

        const chipsEl = document.getElementById('specChips');
        if (specs.length === 0) {
          chipsEl.innerHTML = '';
        } else {
          chipsEl.innerHTML = specs
            .map((s) => {
              const shapeTag = s.shape && s.shape.includes('HIGH') ? ' · High-Mem' : '';
              return (
                '<span class="chip ' +
                (s.eligible ? 'eligible' : 'ineligible') +
                '">' +
                (s.eligible ? '✓ ' : '× ') +
                escapeHtml(s.accelerator + shapeTag) +
                '</span>'
              );
            })
            .join('');
        }

        const runtimes = Array.isArray(data.runtimes) ? data.runtimes : [];
        document.getElementById('activeVal').textContent = String(runtimes.length);
        document.getElementById('updatedText').textContent = data.updatedAt
          ? '同步于 ' + new Date(data.updatedAt).toLocaleTimeString()
          : '等待同步…';

        const listEl = document.getElementById('runtimeList');
        const stopAllBtn = document.getElementById('stopAllBtn');
        stopAllBtn.style.display = runtimes.length > 0 ? 'inline-flex' : 'none';

        if (runtimes.length === 0) {
          listEl.innerHTML = '<div class="empty">当前没有活跃运行的 Colab 实例。</div>';
        } else {
          listEl.innerHTML = runtimes
            .map((rt) => {
              const expText = rt.expireTime
                ? ' · Token 过期: ' + new Date(rt.expireTime).toLocaleTimeString()
                : '';
              return (
                '<div class="runtime-item">' +
                '<div class="runtime-meta">' +
                '<div class="runtime-name">' + escapeHtml(rt.name || rt.endpoint) + '</div>' +
                '<div class="runtime-sub">加速器: ' +
                escapeHtml(rt.accelerator || 'CPU') +
                ' · 状态: ' +
                escapeHtml(rt.state || 'RUNNING') +
                escapeHtml(expText) +
                '</div>' +
                '</div>' +
                '<button class="btn btn-danger" data-stop="' +
                escapeHtml(rt.name || rt.endpoint) +
                '">销毁</button>' +
                '</div>'
              );
            })
            .join('');
        }

        if (data.warning) {
          setStatus(data.warning, 'error');
        }
        reportSize();
      }

      async function callTool(name, args) {
        const res = await sendRequest('tools/call', { name, arguments: args || {} });
        if (res && res.isError) {
          const errText =
            (res.content && res.content[0] && res.content[0].text) || '工具调用失败';
          throw new Error(errText);
        }
        return res;
      }

      async function refreshState() {
        try {
          setBusy(true);
          const res = await callTool('colab_ui_get_state', {});
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('状态已刷新。', 'success');
        } catch (err) {
          setStatus('刷新失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      }

      function stopOAuthPolling() {
        if (oauthPollTimer) {
          clearInterval(oauthPollTimer);
          oauthPollTimer = null;
        }
      }

      async function pollOAuthOnce() {
        try {
          const res = await callTool('colab_ui_oauth_status', {});
          const sc = res && res.structuredContent;
          if (!sc || !sc.oauth) return;
          if (sc.oauth.status === 'success') {
            stopOAuthPolling();
            document.getElementById('oauthPendingBox').classList.remove('visible');
            renderData(sc);
            setStatus('Google 授权成功，已同步官方 Colab API 状态。', 'success');
          } else if (sc.oauth.status === 'error') {
            stopOAuthPolling();
            setStatus('授权失败: ' + (sc.oauth.error || '未知错误'), 'error');
          }
        } catch {
          // ignore transient poll errors
        }
      }

      function openExternalUrl(url) {
        if (!url) return;
        sendRequest('ui/open-link', { url }).catch(() => {
          window.open(url, '_blank', 'noopener,noreferrer');
        });
      }

      function reportSize() {
        const height = Math.max(document.body.scrollHeight, 360);
        sendNotification('ui/notifications/size-changed', { height });
      }

      window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || msg.jsonrpc !== '2.0') return;
        if (msg.id !== undefined && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message || 'RPC error'));
          else resolve(msg.result);
          return;
        }
        if (msg.method === 'ui/notifications/tool-result' && msg.params) {
          if (msg.params.structuredContent) renderData(msg.params.structuredContent);
        } else if (msg.method === 'ui/notifications/host-context-changed' && msg.params) {
          applyHostContext(msg.params);
        }
      });

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
      });

      document.getElementById('openColabQuotaBtn').addEventListener('click', () => {
        openExternalUrl('https://colab.research.google.com/');
      });
      document.getElementById('refreshBtn').addEventListener('click', refreshState);
      document.getElementById('refreshRuntimesBtn').addEventListener('click', refreshState);

      document.getElementById('saveOAuthCfgBtn').addEventListener('click', async () => {
        const client_id = document.getElementById('cfgClientId').value.trim();
        const client_secret = document.getElementById('cfgClientSecret').value.trim();
        const quota_project = document.getElementById('cfgQuotaProject').value.trim();
        if (!client_id || !client_secret) {
          setStatus('请同时填写您自己 GCP 项目的 OAuth Client ID 和 Client Secret。', 'error');
          return;
        }
        try {
          setBusy(true);
          const res = await callTool('colab_ui_save_oauth_config', {
            client_id,
            client_secret,
            quota_project,
          });
          document.getElementById('cfgClientSecret').value = '';
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('自有 GCP OAuth 凭据已保存至本地，现在可以点击「发起 Google 授权」。', 'success');
        } catch (err) {
          setStatus('保存凭据失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      });

      document.getElementById('startOAuthBtn').addEventListener('click', async () => {
        try {
          setBusy(true);
          const res = await callTool('colab_ui_oauth_start', {});
          const sc = res && res.structuredContent;
          if (sc && sc.authUrl) {
            latestAuthUrl = sc.authUrl;
            document.getElementById('oauthUrlText').textContent = sc.authUrl;
            document.getElementById('oauthPendingBox').classList.add('visible');
            openExternalUrl(sc.authUrl);
            stopOAuthPolling();
            oauthPollTimer = setInterval(pollOAuthOnce, 2000);
            setStatus('已发起 Google OAuth 2.0 授权，请在浏览器中完成同意。', '');
          }
        } catch (err) {
          setStatus(err.message, 'error');
        } finally {
          setBusy(false);
          reportSize();
        }
      });

      document.getElementById('openOAuthLinkBtn').addEventListener('click', () => {
        openExternalUrl(latestAuthUrl);
      });

      document.getElementById('copyOAuthLinkBtn').addEventListener('click', async () => {
        if (!latestAuthUrl) return;
        try {
          await navigator.clipboard.writeText(latestAuthUrl);
          setStatus('已复制授权链接，请粘贴到浏览器打开。', 'success');
        } catch {
          setStatus('复制失败，请手动选中上方链接复制。', 'error');
        }
      });

      document.getElementById('checkOAuthBtn').addEventListener('click', pollOAuthOnce);

      document.getElementById('submitCodeBtn').addEventListener('click', async () => {
        const val = document.getElementById('manualCodeInput').value.trim();
        if (!val) {
          setStatus('请先粘贴回调 URL 或授权码 (code)。', 'error');
          return;
        }
        try {
          setBusy(true);
          const res = await callTool('colab_ui_oauth_complete', { code_or_url: val });
          stopOAuthPolling();
          document.getElementById('oauthPendingBox').classList.remove('visible');
          document.getElementById('manualCodeInput').value = '';
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('手动授权成功，已同步官方 Colab API 状态。', 'success');
        } catch (err) {
          setStatus('手动授权失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      });

      document.getElementById('logoutBtn').addEventListener('click', async () => {
        try {
          setBusy(true);
          const res = await callTool('colab_ui_logout', {});
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('已退出登录并清除本地持久化令牌。', 'success');
        } catch (err) {
          setStatus('退出失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      });

      document.getElementById('stopAllBtn').addEventListener('click', async () => {
        try {
          setBusy(true);
          setStatus('正在销毁全部活跃实例…', '');
          const res = await callTool('colab_stop_runtime', { stop_all: true });
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('已清空全部活跃实例。', 'success');
        } catch (err) {
          setStatus('清空失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      });

      document.getElementById('runtimeList').addEventListener('click', async (ev) => {
        const btn = ev.target.closest('button[data-stop]');
        if (!btn) return;
        const rtName = btn.getAttribute('data-stop');
        try {
          setBusy(true);
          setStatus('正在销毁运行时 ' + rtName + '…', '');
          const res = await callTool('colab_stop_runtime', { runtime: rtName });
          if (res && res.structuredContent) renderData(res.structuredContent);
          setStatus('已销毁运行时 ' + rtName + '。', 'success');
        } catch (err) {
          setStatus('销毁失败: ' + err.message, 'error');
        } finally {
          setBusy(false);
        }
      });

      document.querySelectorAll('button[data-accel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const accel = btn.getAttribute('data-accel');
          try {
            setBusy(true);
            setStatus('正在通过官方 API 启动 ' + accel + ' 运行时…', '');
            await callTool('colab_create_runtime', { accelerator: accel });
            await refreshState();
            setStatus('已启动 ' + accel + ' 运行时。', 'success');
          } catch (err) {
            setStatus('启动失败: ' + err.message, 'error');
          } finally {
            setBusy(false);
          }
        });
      });

      sendRequest('ui/initialize', {
        appInfo: { name: 'colab-control-dashboard', version: '3.0.0' },
        appCapabilities: {},
        protocolVersion: '2026-01-26',
      })
        .then((initRes) => {
          if (initRes && initRes.hostContext) applyHostContext(initRes.hostContext);
          sendNotification('ui/notifications/initialized', {});
          refreshState();
        })
        .catch(() => {
          refreshState();
        });
    })();
  </script>
</body>
</html>`;
}
