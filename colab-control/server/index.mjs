#!/usr/bin/env node
import readline from 'node:readline';
import {
  clearCredentials,
  ColabApiError,
  completeBrowserOAuthManual,
  createRuntime,
  deleteRuntime,
  downloadFile,
  ensureAuthenticated,
  executeCodeOnRuntime,
  getCredentialStatus,
  getOAuthSessionStatus,
  getSubscription,
  listRuntimes,
  listRuntimeSpecs,
  saveOAuthConfig,
  startBrowserOAuthLogin,
  uploadFile,
} from './colab-client.mjs';
import {
  DASHBOARD_MIME_TYPE,
  DASHBOARD_URI,
  renderDashboardHtml,
} from './dashboard.mjs';

const SERVER_INFO = {
  name: 'colab-control',
  version: '3.0.0',
};

const SUPPORTED_ACCELERATORS = ['CPU', 'T4', 'L4', 'A100', 'H100', 'G4', 'TPU_V5E1', 'TPU_V6E1'];

const TOOLS = [
  {
    name: 'colab_open_settings',
    title: 'Colab 状态与授权面板',
    description:
      '打开 Colab Control 可视化控制面板，用于配置用户自有 GCP OAuth 2.0 凭据与 Quota Project、发起 Google 账号授权，以及查看订阅层级、可用 GPU/TPU 规格与活跃运行时。',
    inputSchema: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['overview', 'runtimes'],
          description: '可选初始打开的标签页：overview（状态与授权）或 runtimes（实例与算力）',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: DASHBOARD_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Colab 算力面板' },
          { type: 'global', title: 'Colab Control' },
        ],
      },
    },
  },
  {
    name: 'colab_configure_oauth',
    description:
      '保存用户自有 Google Cloud 项目的 Desktop OAuth 2.0 凭据（client_id、client_secret）及 quota_project（x-goog-user-project），仅本地 0600 持久化存储。',
    inputSchema: {
      type: 'object',
      properties: {
        client_id: {
          type: 'string',
          description: '用户自有 GCP 项目的 Desktop OAuth Client ID',
        },
        client_secret: {
          type: 'string',
          description: '用户自有 GCP 项目的 Desktop OAuth Client Secret',
        },
        quota_project: {
          type: 'string',
          description: '已启用 colaboratory.googleapis.com 的 GCP Quota Project ID',
        },
      },
      required: ['client_id', 'client_secret'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_login',
    description:
      '使用用户自有 GCP OAuth 2.0 凭据发起标准浏览器授权（PKCE + 127.0.0.1 本地回调），完成后保存刷新令牌并返回官方 Colab API 状态。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: { ui: { resourceUri: DASHBOARD_URI } },
  },
  {
    name: 'colab_logout',
    description: '退出当前登录的 Google Colab 账号并清除本地持久化授权令牌。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'colab_status',
    description:
      '通过官方 colaboratory.googleapis.com REST API 查询当前账号的 Colab 订阅层级（Free / Pro / Pro+）、有资格使用的 CPU/GPU/TPU 规格清单与活跃运行时列表，并渲染状态面板。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: { ui: { resourceUri: DASHBOARD_URI } },
  },
  {
    name: 'colab_balance',
    description:
      'colab_status 的兼容别名：通过官方 Colab REST API 返回订阅层级、可用硬件规格与活跃运行时（官方 API 不公开非公开 CCU 精确数值）。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: { ui: { resourceUri: DASHBOARD_URI } },
  },
  {
    name: 'colab_list_specs',
    description: '调用官方 v1beta/runtimespecs 与 v1beta/subscription 列出当前账号有资格申请的 CPU / GPU / TPU 运行时规格。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'colab_auto_run',
    description:
      '一键自动调度 Colab 官方算力：校验授权 -> 优先复用同规格活跃实例或按官方可用规格创建（默认 L4，无资格或无余量时自动回退 T4）-> 通过授权 Jupyter WebSocket 执行 Python -> 在 finally 中按 auto_stop 自动释放新创建的实例。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '需要在 Colab 运行时中执行的 Python 代码',
        },
        accelerator: {
          type: 'string',
          enum: SUPPORTED_ACCELERATORS,
          default: 'L4',
          description: '目标加速器类型，默认 L4（不可用时自动回退 T4）',
        },
        reuse_existing: {
          type: 'boolean',
          default: true,
          description: '是否优先复用同规格的活跃运行时，默认 true',
        },
        auto_stop: {
          type: 'boolean',
          default: true,
          description: '执行结束后是否自动销毁本次新创建的运行时，默认 true',
        },
        high_mem: {
          type: 'boolean',
          default: false,
          description: '是否请求高内存规格（需账号具备对应规格资格）',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_create_runtime',
    description: '调用官方 v1beta/runtimes 按指定卡型创建一个 Google Colab 运行时（需当前账号有资格使用该规格）。',
    inputSchema: {
      type: 'object',
      properties: {
        accelerator: {
          type: 'string',
          enum: SUPPORTED_ACCELERATORS,
          default: 'L4',
          description: '加速器类型',
        },
        high_mem: {
          type: 'boolean',
          default: false,
          description: '是否请求高内存机型（仅部分规格支持）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'colab_exec',
    description:
      '通过官方 connectionInfo 授权的 Jupyter Kernel WebSocket 在指定 Colab 运行时中执行 Python 代码。传入返回的 session (kernelId) 可复用远端状态与变量。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '要执行的 Python 代码',
        },
        runtime: {
          type: 'string',
          description: '目标运行时名称（如 runtimes/{id}，不传时默认使用第一个活跃运行时）',
        },
        session: {
          type: 'string',
          description: '可选 Kernel ID，用于复用同一远端 Python 会话状态',
        },
        timeout_seconds: {
          type: 'integer',
          default: 120,
          minimum: 5,
          maximum: 3600,
          description: '单次执行超时时间（秒），默认 120',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_transfer_file',
    description:
      '通过官方 connectionInfo 授权的 Jupyter 文件通道（GET /files/{path} 与 PUT /api/contents/{path}）在本地与 Colab 运行时之间直传文件（上传超过 30MB 自动分片）。',
    inputSchema: {
      type: 'object',
      properties: {
        direction: {
          type: 'string',
          enum: ['upload', 'download'],
          description: '传输方向：upload（本地 -> Colab）或 download（Colab -> 本地）',
        },
        runtime: {
          type: 'string',
          description: '目标运行时名称（如 runtimes/{id}）',
        },
        local_path: {
          type: 'string',
          description: '本地文件绝对或相对路径',
        },
        remote_path: {
          type: 'string',
          description: 'Colab 运行时内路径（不带前导 /，如 content/data.tar.gz）',
        },
      },
      required: ['direction', 'runtime', 'local_path', 'remote_path'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_stop_runtime',
    description:
      '调用官方 DELETE v1beta/runtimes/{id} 销毁单个指定运行时，或通过 stop_all: true 清空全部活跃实例，并刷新状态面板。',
    inputSchema: {
      type: 'object',
      properties: {
        runtime: {
          type: 'string',
          description: '要销毁的运行时名称（当 stop_all 为 false 时必填）',
        },
        stop_all: {
          type: 'boolean',
          default: false,
          description: '是否一键销毁全部活跃运行时，默认 false',
        },
      },
      additionalProperties: false,
    },
    _meta: { ui: { resourceUri: DASHBOARD_URI } },
  },
  {
    name: 'colab_ui_get_state',
    description: 'UI 面板内部工具：获取当前授权状态、订阅层级、可用规格与活跃运行时快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_save_oauth_config',
    description: 'UI 面板内部工具：保存用户自有 GCP OAuth 2.0 凭据与 Quota Project。',
    inputSchema: {
      type: 'object',
      properties: {
        client_id: { type: 'string' },
        client_secret: { type: 'string' },
        quota_project: { type: 'string' },
      },
      required: ['client_id', 'client_secret'],
      additionalProperties: false,
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_start',
    description: 'UI 面板内部工具：使用用户自有 GCP OAuth 凭据发起浏览器授权。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_status',
    description: 'UI 面板内部工具：查询当前 OAuth 授权进度并在成功后返回最新状态快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_complete',
    description: 'UI 面板内部工具：粘贴回调 URL 或授权码手动完成 OAuth 授权。',
    inputSchema: {
      type: 'object',
      properties: { code_or_url: { type: 'string' } },
      required: ['code_or_url'],
      additionalProperties: false,
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_logout',
    description: 'UI 面板内部工具：退出登录并清除本地持久化授权令牌。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
];

function matchesAccelerator(rt, target) {
  const accel = String(rt?.accelerator || 'CPU').toUpperCase();
  const want = String(target || 'L4').toUpperCase();
  if (accel === want) return true;
  if (want === 'CPU') return accel === 'CPU' || accel === 'NONE';
  if (want === 'TPU_V5E1') return accel === 'V5E1' || accel === 'TPU_V5E1';
  if (want === 'TPU_V6E1') return accel === 'V6E1' || accel === 'TPU_V6E1';
  return accel.includes(want);
}

async function fetchDashboardSnapshot({ interactive = true } = {}) {
  if (interactive) {
    await ensureAuthenticated();
  }

  const auth = await getCredentialStatus();
  if (!auth.authenticated) {
    return {
      snapshot: {
        auth,
        subscriptionTier: '未登录',
        runtimeSpecs: [],
        runtimes: [],
        updatedAt: new Date().toISOString(),
        warning: auth.oauthConfigured
          ? '已配置自有 GCP OAuth 凭据，点击「发起 Google 授权」即可完成登录。'
          : '尚未配置自有 GCP OAuth 凭据或官方 google-colab-cli 登录态，请先在下方完成配置。',
      },
      warnings: ['未登录'],
    };
  }

  const [subRes, specsRes, runtimesRes] = await Promise.allSettled([
    getSubscription({ interactive }),
    listRuntimeSpecs({ interactive }),
    listRuntimes({ interactive }),
  ]);

  const warnings = [];
  const subscriptionTier =
    subRes.status === 'fulfilled'
      ? subRes.value.subscriptionTier
      : (warnings.push(`订阅查询异常: ${subRes.reason?.message || subRes.reason}`), 'Unknown');

  const runtimeSpecs =
    specsRes.status === 'fulfilled'
      ? specsRes.value
      : (warnings.push(`规格查询异常: ${specsRes.reason?.message || specsRes.reason}`), []);

  const runtimes =
    runtimesRes.status === 'fulfilled'
      ? runtimesRes.value.map((item) => ({
          name: item.name,
          runtimeId: item.runtimeId,
          endpoint: item.name,
          accelerator: item.accelerator,
          shape: item.shape,
          state: item.state,
          expireTime: item.connectionInfo?.expireTime || null,
        }))
      : (warnings.push(`运行时查询异常: ${runtimesRes.reason?.message || runtimesRes.reason}`), []);

  const snapshot = {
    auth,
    subscriptionTier,
    runtimeSpecs,
    runtimes,
    updatedAt: new Date().toISOString(),
    warning: warnings.length > 0 ? warnings.join('；') : undefined,
  };

  return { snapshot, warnings };
}

function formatStatusText(snapshot, extraPrefix = '') {
  const lines = [];
  if (extraPrefix) lines.push(extraPrefix, '');
  const accountLabel = snapshot.auth?.email ? ` | 账号: ${snapshot.auth.email}` : '';
  const sourceLabel =
    snapshot.auth?.authSource === 'colab-cli'
      ? ' | 凭据来源: colab-cli'
      : snapshot.auth?.authSource === 'plugin-oauth'
        ? ' | 凭据来源: 自有 GCP OAuth'
        : '';
  lines.push(`Colab 官方 API 状态（套餐: ${snapshot.subscriptionTier}${accountLabel}${sourceLabel}）`);
  if (snapshot.auth?.quotaProject) {
    lines.push(`Quota Project: ${snapshot.auth.quotaProject}`);
  }

  const eligibleSpecs = (snapshot.runtimeSpecs || []).filter((s) => s.eligible);
  if (eligibleSpecs.length > 0) {
    const labels = eligibleSpecs.map(
      (s) => `${s.accelerator}${s.shape && s.shape.includes('HIGH') ? ' (High-Mem)' : ''}`,
    );
    lines.push(`可用硬件规格 (${eligibleSpecs.length} 项): ${[...new Set(labels)].join(', ')}`);
  } else {
    lines.push('可用硬件规格: 暂无数据');
  }

  lines.push('');
  if (!snapshot.runtimes || snapshot.runtimes.length === 0) {
    lines.push('活跃实例: 无');
  } else {
    lines.push(`活跃实例 (${snapshot.runtimes.length} 台):`);
    for (const rt of snapshot.runtimes) {
      const exp = rt.expireTime ? ` | Token 过期: ${rt.expireTime}` : '';
      lines.push(`  - ${rt.name} (${rt.accelerator}, ${rt.state}${exp})`);
    }
  }
  if (snapshot.warning) {
    lines.push('', `提示: ${snapshot.warning}`);
  }
  return lines.join('\n');
}

async function handleColabOpenSettings(args = {}) {
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  const initialTab = args.tab === 'runtimes' ? 'runtimes' : 'overview';

  return {
    content: [
      {
        type: 'text',
        text: snapshot.auth?.authenticated
          ? formatStatusText(snapshot, '已打开 Colab Control 算力面板。')
          : '已打开 Colab Control 算力面板（请先配置自有 GCP OAuth 凭据或登录官方 google-colab-cli）。',
      },
    ],
    structuredContent: {
      ...snapshot,
      initialTab,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleColabConfigureOAuth(args = {}) {
  const saved = await saveOAuthConfig({
    client_id: args.client_id,
    client_secret: args.client_secret,
    quota_project: args.quota_project,
  });
  return {
    content: [
      {
        type: 'text',
        text: `已保存自有 GCP OAuth 凭据至 ${saved.configPath}${saved.quotaProject ? `（Quota Project: ${saved.quotaProject}）` : ''}。现在可调用 colab_login 发起授权。`,
      },
    ],
    structuredContent: {
      configured: saved.configured,
      quotaProject: saved.quotaProject || null,
      configPath: saved.configPath,
    },
  };
}

async function handleColabLogin() {
  const loginRes = await startBrowserOAuthLogin({ autoOpen: true, waitForCompletion: true });
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [
      {
        type: 'text',
        text: formatStatusText(
          snapshot,
          `Google Colab API 授权成功${loginRes.email ? `（${loginRes.email}）` : ''}，令牌已本地持久化。`,
        ),
      },
    ],
    structuredContent: {
      ...snapshot,
      initialTab: 'overview',
    },
  };
}

async function handleColabLogout() {
  const cleared = await clearCredentials();
  return {
    content: [{ type: 'text', text: `已退出登录并清除本地持久化令牌 (${cleared.authPath})。` }],
    structuredContent: cleared,
  };
}

async function handleColabStatus() {
  const { snapshot } = await fetchDashboardSnapshot({ interactive: true });
  return {
    content: [{ type: 'text', text: formatStatusText(snapshot) }],
    structuredContent: snapshot,
  };
}

async function handleColabListSpecs() {
  await ensureAuthenticated();
  const [sub, specs] = await Promise.all([
    getSubscription({ interactive: true }),
    listRuntimeSpecs({ interactive: true }),
  ]);
  const payload = {
    subscriptionTier: sub.subscriptionTier,
    rawTier: sub.tier,
    eligibleSpecs: specs.filter((s) => s.eligible),
    ineligibleSpecs: specs.filter((s) => !s.eligible),
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

async function handleColabCreateRuntime(args = {}) {
  const accelerator = String(args.accelerator || 'L4').toUpperCase();
  if (!SUPPORTED_ACCELERATORS.includes(accelerator)) {
    throw new ColabApiError(
      `不支持的加速器类型 "${accelerator}"，可选值: ${SUPPORTED_ACCELERATORS.join(', ')}`,
      { code: 'INVALID_ARGUMENT' },
    );
  }
  const highMem = Boolean(args.high_mem);
  await ensureAuthenticated();
  const created = await createRuntime({ accelerator, highMem });
  return {
    content: [
      {
        type: 'text',
        text: `已通过官方 API 创建 Colab 运行时 (${created.accelerator}): ${created.name}`,
      },
    ],
    structuredContent: {
      accelerator: created.accelerator,
      runtime: created.name,
      runtimeId: created.runtimeId,
      shape: created.shape,
      expireTime: created.connectionInfo?.expireTime || null,
    },
  };
}

function formatExecOutput(execRes) {
  const parts = [];
  if (execRes.stdout) parts.push(execRes.stdout.trimEnd());
  if (execRes.results?.length) parts.push(execRes.results.join('\n'));
  if (execRes.stderr) parts.push(`[stderr]\n${execRes.stderr.trimEnd()}`);
  if (execRes.errors?.length) {
    parts.push(...execRes.errors.map((e) => e.traceback || `${e.ename}: ${e.evalue}`));
  }
  return parts.join('\n') || '(无输出)';
}

async function handleColabExec(args = {}) {
  const { code, runtime, session, timeout_seconds } = args;
  if (!code || typeof code !== 'string') {
    throw new ColabApiError('参数 code 必须为非空字符串', { code: 'INVALID_ARGUMENT' });
  }
  await ensureAuthenticated();
  const timeoutMs = Number.isFinite(Number(timeout_seconds))
    ? Number(timeout_seconds) * 1000
    : 120_000;

  const execRes = await executeCodeOnRuntime({
    runtime,
    code,
    session,
    timeoutMs,
  });

  return {
    content: [
      {
        type: 'text',
        text: [
          `[Runtime: ${execRes.runtime} (${execRes.accelerator}) | Session: ${execRes.session} | Status: ${execRes.status}]`,
          formatExecOutput(execRes),
        ].join('\n'),
      },
    ],
    structuredContent: execRes,
  };
}

async function handleColabAutoRun(args = {}) {
  const code = args.code;
  if (!code || typeof code !== 'string') {
    throw new ColabApiError('参数 code 必须为非空字符串', { code: 'INVALID_ARGUMENT' });
  }

  const requestedAccelerator = String(args.accelerator || 'L4').toUpperCase();
  const reuseExisting = args.reuse_existing !== false;
  const autoStop = args.auto_stop !== false;
  const highMem = Boolean(args.high_mem);

  await ensureAuthenticated();

  let runtimeName = '';
  let actualAccelerator = requestedAccelerator;
  let reused = false;
  let createdByThisCall = false;
  let stopped = false;
  let stopError = null;

  // 1. 优先复用同规格活跃运行时（遵循官方复用建议）
  if (reuseExisting) {
    const existingList = await listRuntimes({ interactive: true });
    const matched = existingList.find((rt) => matchesAccelerator(rt, requestedAccelerator));
    if (matched) {
      runtimeName = matched.name;
      actualAccelerator = matched.accelerator;
      reused = true;
    }
  }

  // 2. 按需创建（L4 无资格或无余量时自动回退 T4）
  if (!runtimeName) {
    try {
      const created = await createRuntime({ accelerator: requestedAccelerator, highMem });
      runtimeName = created.name;
      actualAccelerator = created.accelerator;
      createdByThisCall = true;
    } catch (err) {
      if (requestedAccelerator === 'L4') {
        const fallback = await createRuntime({ accelerator: 'T4', highMem: false });
        runtimeName = fallback.name;
        actualAccelerator = fallback.accelerator;
        createdByThisCall = true;
      } else {
        throw err;
      }
    }
  }

  let execOutcome = null;
  let execError = null;

  try {
    execOutcome = await executeCodeOnRuntime({
      runtime: runtimeName,
      code,
      timeoutMs: 180_000,
    });
  } catch (err) {
    execError = err;
  } finally {
    if (autoStop && createdByThisCall && runtimeName) {
      try {
        await deleteRuntime(runtimeName, { allowMissing: true });
        stopped = true;
      } catch (err) {
        stopError = err?.message || String(err);
      }
    }
  }

  if (execError) {
    const suffix = stopped
      ? `（已自动销毁新创建的运行时 ${runtimeName}）`
      : stopError
        ? `（警告：自动销毁运行时 ${runtimeName} 失败: ${stopError}）`
        : '';
    throw new ColabApiError(`colab_auto_run 执行失败: ${execError.message}${suffix}`, {
      code: execError.code || 'EXEC_ERROR',
      details: { runtime: runtimeName, actualAccelerator, reused, stopped, stopError },
    });
  }

  const summary = {
    runtime: runtimeName,
    accelerator: actualAccelerator,
    reused,
    autoStopped: stopped,
    stopError,
    execution: execOutcome,
  };

  return {
    content: [
      {
        type: 'text',
        text: [
          `Colab 自动执行完成（卡型: ${actualAccelerator} | 实例: ${runtimeName} | ${reused ? '复用现有' : '新创建'} | ${stopped ? '已自动销毁' : '保留运行'}）`,
          '',
          formatExecOutput(execOutcome),
        ].join('\n'),
      },
    ],
    structuredContent: summary,
  };
}

async function handleColabTransferFile(args = {}) {
  const { direction, runtime, local_path, remote_path } = args;
  if (!runtime || !local_path || !remote_path) {
    throw new ColabApiError('runtime、local_path、remote_path 均为必填参数', {
      code: 'INVALID_ARGUMENT',
    });
  }
  await ensureAuthenticated();

  let res;
  if (direction === 'upload') {
    res = await uploadFile({ runtime, localPath: local_path, remotePath: remote_path });
  } else if (direction === 'download') {
    res = await downloadFile({ runtime, remotePath: remote_path, localPath: local_path });
  } else {
    throw new ColabApiError('direction 必须为 upload 或 download', { code: 'INVALID_ARGUMENT' });
  }

  return {
    content: [
      {
        type: 'text',
        text: `${direction === 'upload' ? '上传' : '下载'}成功: ${res.bytes} bytes (${local_path} <-> ${remote_path})${res.chunked ? `，共 ${res.chunks} 个分片` : ''}`,
      },
    ],
    structuredContent: res,
  };
}

async function handleColabStopRuntime(args = {}) {
  const stopAll = Boolean(args.stop_all);
  const targetRuntime = args.runtime;

  if (!stopAll && !targetRuntime) {
    throw new ColabApiError('请提供 runtime 名称，或设置 stop_all: true 清空全部活跃实例', {
      code: 'INVALID_ARGUMENT',
    });
  }

  await ensureAuthenticated();
  const stoppedList = [];
  const errors = [];

  if (stopAll) {
    const active = await listRuntimes({ interactive: true });
    for (const rt of active) {
      if (!rt.name) continue;
      try {
        await deleteRuntime(rt.name, { allowMissing: true });
        stoppedList.push(rt.name);
      } catch (err) {
        errors.push(`${rt.name}: ${err.message}`);
      }
    }
  } else {
    const delRes = await deleteRuntime(targetRuntime, { allowMissing: true });
    stoppedList.push(delRes.runtime);
  }

  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  const prefix =
    stoppedList.length > 0
      ? `已销毁运行时 (${stoppedList.length} 台): ${stoppedList.join(', ')}${errors.length ? `\n部分失败: ${errors.join('; ')}` : ''}`
      : '当前没有需要销毁的活跃运行时。';

  return {
    content: [{ type: 'text', text: formatStatusText(snapshot, prefix) }],
    structuredContent: {
      ...snapshot,
      stoppedRuntimes: stoppedList,
      stopErrors: errors,
    },
  };
}

async function handleUiGetState() {
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: formatStatusText(snapshot) }],
    structuredContent: {
      ...snapshot,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleUiSaveOAuthConfig(args = {}) {
  await saveOAuthConfig({
    client_id: args.client_id,
    client_secret: args.client_secret,
    quota_project: args.quota_project,
  });
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: '已保存自有 GCP OAuth 凭据。' }],
    structuredContent: {
      ...snapshot,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleUiOAuthStart() {
  const started = await startBrowserOAuthLogin({
    autoOpen: false,
    waitForCompletion: false,
  });
  return {
    content: [{ type: 'text', text: '已生成 Google OAuth 2.0 授权链接。' }],
    structuredContent: started,
  };
}

async function handleUiOAuthComplete(args = {}) {
  await completeBrowserOAuthManual(args.code_or_url);
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: 'Google OAuth 授权已完成，已刷新最新状态。' }],
    structuredContent: {
      ...snapshot,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleUiOAuthStatus() {
  const oauth = getOAuthSessionStatus();
  if (oauth.status === 'success') {
    const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
    return {
      content: [{ type: 'text', text: 'Google OAuth 登录成功，已刷新最新状态。' }],
      structuredContent: {
        ...snapshot,
        oauth,
      },
    };
  }
  return {
    content: [{ type: 'text', text: `OAuth 状态: ${oauth.status}` }],
    structuredContent: { oauth },
  };
}

async function handleUiLogout() {
  const cleared = await clearCredentials();
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: '已退出登录并清除本地持久化令牌。' }],
    structuredContent: {
      ...snapshot,
      cleared,
      initialTab: 'overview',
    },
  };
}

async function dispatchToolCall(name, args) {
  switch (name) {
    case 'colab_open_settings':
      return handleColabOpenSettings(args);
    case 'colab_configure_oauth':
      return handleColabConfigureOAuth(args);
    case 'colab_login':
      return handleColabLogin();
    case 'colab_logout':
      return handleColabLogout();
    case 'colab_status':
    case 'colab_balance':
      return handleColabStatus();
    case 'colab_list_specs':
      return handleColabListSpecs();
    case 'colab_auto_run':
      return handleColabAutoRun(args);
    case 'colab_create_runtime':
      return handleColabCreateRuntime(args);
    case 'colab_exec':
      return handleColabExec(args);
    case 'colab_transfer_file':
      return handleColabTransferFile(args);
    case 'colab_stop_runtime':
      return handleColabStopRuntime(args);
    case 'colab_ui_get_state':
      return handleUiGetState();
    case 'colab_ui_save_oauth_config':
      return handleUiSaveOAuthConfig(args);
    case 'colab_ui_oauth_start':
      return handleUiOAuthStart();
    case 'colab_ui_oauth_status':
      return handleUiOAuthStatus();
    case 'colab_ui_oauth_complete':
      return handleUiOAuthComplete(args);
    case 'colab_ui_logout':
      return handleUiLogout();
    default:
      throw new ColabApiError(`未知工具: ${name}`, { code: 'METHOD_NOT_FOUND' });
  }
}

function sendMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  sendMessage({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  sendMessage({ jsonrpc: '2.0', id, error });
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    switch (method) {
      case 'initialize': {
        const clientVersion = params?.protocolVersion || '2024-11-05';
        if (!isNotification) {
          sendResult(id, {
            protocolVersion: clientVersion,
            capabilities: {
              tools: {},
              resources: {},
            },
            serverInfo: SERVER_INFO,
          });
        }
        return;
      }
      case 'notifications/initialized':
      case 'initialized':
        return;
      case 'ping': {
        if (!isNotification) sendResult(id, {});
        return;
      }
      case 'tools/list': {
        if (!isNotification) sendResult(id, { tools: TOOLS });
        return;
      }
      case 'tools/call': {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const result = await dispatchToolCall(toolName, toolArgs);
          if (!isNotification) sendResult(id, result);
        } catch (err) {
          if (!isNotification) {
            sendResult(id, {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: err instanceof Error ? err.message : String(err),
                },
              ],
            });
          }
        }
        return;
      }
      case 'resources/list': {
        if (!isNotification) {
          sendResult(id, {
            resources: [
              {
                uri: DASHBOARD_URI,
                name: 'Colab Control 官方 API 状态与授权面板',
                description:
                  '配置用户自有 GCP OAuth 凭据、管理 Google Colab 官方 REST API 授权、查看订阅层级、可用硬件规格与活跃运行时',
                mimeType: DASHBOARD_MIME_TYPE,
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          });
        }
        return;
      }
      case 'resources/read': {
        const uri = params?.uri;
        if (uri !== DASHBOARD_URI) {
          if (!isNotification) sendError(id, -32602, `未知资源 URI: ${uri}`);
          return;
        }
        if (!isNotification) {
          sendResult(id, {
            contents: [
              {
                uri: DASHBOARD_URI,
                mimeType: DASHBOARD_MIME_TYPE,
                text: renderDashboardHtml(),
                _meta: { ui: { prefersBorder: false } },
              },
            ],
          });
        }
        return;
      }
      default: {
        if (!isNotification) {
          sendError(id, -32601, `Method not found: ${method}`);
        }
      }
    }
  } catch (err) {
    if (!isNotification) {
      sendError(id, -32603, err instanceof Error ? err.message : String(err));
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err.message}`);
    return;
  }
  handleRequest(parsed);
});
