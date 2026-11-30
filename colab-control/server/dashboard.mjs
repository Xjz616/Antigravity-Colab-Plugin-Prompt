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
  <title>Colab Control 算力仪表盘</title>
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
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .title-group {
      display: flex;
      align-items: center;
      gap: 8px;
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

    .section {
      margin-bottom: 12px;
    }
    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .section-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .bar-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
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

    .runtime-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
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
    .runtime-sub {
      font-size: 11px;
      color: var(--text-muted);
    }
    .empty {
      color: var(--text-muted);
      font-size: 12px;
      padding: 6px 0;
    }

    .quick-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .status-bar {
      margin-top: 8px;
      padding: 7px 10px;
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
      <h1 class="title">Colab 算力仪表盘</h1>
      <span id="tierBadge" class="badge">加载中...</span>
    </div>
    <button id="refreshBtn" class="btn">刷新余额</button>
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
      <div id="updatedText" class="kpi-label" style="margin-top:6px;margin-bottom:0">等待数据...</div>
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
    <div id="statusBar" class="status-bar"></div>
  </div>

  <script>
    (function () {
      const CARD_RATES = ${JSON.stringify(CARD_RATES)};
      let rpcId = 1;
      const pending = new Map();
      let busy = false;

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

      function setStatus(text, type) {
        const el = document.getElementById('statusBar');
        if (!text) {
          el.className = 'status-bar';
          el.textContent = '';
          return;
        }
        el.className = 'status-bar visible' + (type ? ' ' + type : '');
        el.textContent = text;
      }

      function setBusy(state) {
        busy = state;
        document.querySelectorAll('button').forEach((btn) => {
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

      function renderData(data) {
        if (!data || typeof data !== 'object') return;
        const balance = Number(data.currentBalance ?? 0);
        const rate = Number(data.consumptionRateHourly ?? 0);
        const runtimes = Array.isArray(data.runtimes) ? data.runtimes : [];
        const activeCount = Number(data.assignmentsCount ?? runtimes.length);
        const tier = data.subscriptionTier || 'Unknown';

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

        if (data.warning) {
          setStatus(data.warning, 'error');
        }
        reportSize();
      }

      async function callTool(name, args) {
        if (busy) return;
        setBusy(true);
        setStatus('正在执行 ' + name + ' ...');
        try {
          const res = await sendRequest('tools/call', { name, arguments: args || {} });
          if (res && res.isError) {
            const msg = (res.content && res.content[0] && res.content[0].text) || '调用失败';
            setStatus(msg, 'error');
          } else {
            if (res && res.structuredContent) {
              renderData(res.structuredContent);
            }
            setStatus('操作已完成', 'success');
          }
          return res;
        } catch (err) {
          setStatus('调用失败: ' + (err && err.message ? err.message : String(err)), 'error');
        } finally {
          setBusy(false);
        }
      }

      document.getElementById('refreshBtn').addEventListener('click', () => {
        callTool('colab_balance', {});
      });

      document.getElementById('stopAllBtn').addEventListener('click', () => {
        callTool('colab_stop_runtime', { stop_all: true });
      });

      document.querySelectorAll('[data-accel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const accelerator = btn.getAttribute('data-accel');
          await callTool('colab_create_runtime', { accelerator });
          await callTool('colab_balance', {});
        });
      });

      document.getElementById('runtimeList').addEventListener('click', (e) => {
        const target = e.target.closest('[data-stop]');
        if (!target) return;
        const runtime = target.getAttribute('data-stop');
        callTool('colab_stop_runtime', { runtime });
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
          const payload = msg.params && (msg.params.structuredContent || msg.params.result?.structuredContent);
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
        appInfo: { name: 'colab-control-dashboard', version: '1.0.0' },
        appCapabilities: {},
      })
        .then((res) => {
          if (res && res.hostContext) applyHostContext(res.hostContext);
          sendNotification('ui/notifications/initialized', {});
          reportSize();
        })
        .catch(() => {
          // 独立预览模式忽略握手失败
        });
    })();
  </script>
</body>
</html>`;
}
