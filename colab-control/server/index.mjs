#!/usr/bin/env node
import crypto from 'node:crypto';
import readline from 'node:readline';
import {
  clearCredentials,
  ColabApiError,
  createRuntime,
  createSession,
  deleteRuntime,
  downloadFile,
  executeCode,
  getCcuInfo,
  getCredentialStatus,
  getOAuthSessionStatus,
  getSubscription,
  importGcloudCredentials,
  listRuntimes,
  listRuntimeSpecs,
  saveCredentials,
  startBrowserOAuthLogin,
  uploadFile,
} from './colab-client.mjs';
import {
  CARD_RATES,
  DASHBOARD_MIME_TYPE,
  DASHBOARD_URI,
  renderDashboardHtml,
} from './dashboard.mjs';

const SERVER_INFO = {
  name: 'colab-control',
  version: '1.1.0',
};

const SUPPORTED_ACCELERATORS = ['T4', 'L4', 'A100', 'TPU_V5E1', 'CPU'];

const TOOLS = [
  {
    name: 'colab_open_settings',
    title: 'Colab 设置与剩余额度',
    description:
      '打开 Colab Control 可视化设置与剩余额度面板，支持浏览器 Google OAuth 一键登录（含自动续期）、本机 gcloud 一键导入、手动配置 Token 以及实时查看剩余 CCU 额度与活跃实例。',
    inputSchema: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['overview', 'login'],
          description: '可选初始打开的标签页：overview（剩余额度与算力）或 login（账号登录与设置）',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: DASHBOARD_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Colab 设置与额度' },
          { type: 'global', title: 'Colab Control' },
        ],
      },
    },
  },
  {
    name: 'colab_balance',
    description:
      '并发查询 Google Colab 剩余计算单元（CCU）、当前消耗速率、订阅等级与活跃运行时列表，并在支持的界面中渲染原生余额仪表盘。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: DASHBOARD_URI,
      },
    },
  },
  {
    name: 'colab_list_specs',
    description: '列出当前账号有资格申请的所有 Google Colab CPU / GPU / TPU 运行时规格。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'colab_auto_run',
    description:
      '一键自动调度 Colab 算力：先查余额防超支 -> 优先复用同规格活跃实例或按需创建（默认 L4，不可用时回退 T4）-> 远程执行 Python 代码（支持超时自动重连）-> 无论成功与否在 finally 中按 auto_stop 自动销毁新开实例。',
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
        min_balance: {
          type: 'number',
          default: 2.0,
          description: '最低剩余 CCU 门槛，低于该值时拒绝开卡，默认 2.0',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_create_runtime',
    description: '按指定卡型手动创建一个 Google Colab 运行时（T4 / L4 / A100 / TPU_V5E1 / CPU）。',
    inputSchema: {
      type: 'object',
      properties: {
        accelerator: {
          type: 'string',
          enum: SUPPORTED_ACCELERATORS,
          default: 'L4',
          description: '加速器类型：T4 / L4 / A100 / TPU_V5E1 / CPU',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'colab_exec',
    description:
      '在指定的 Colab runtime 或 session 中执行 Python 代码。当传入 session 且遇到 DEADLINE_EXCEEDED 时，会自动携带同一 executionId 重连取回结果。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '要执行的 Python 代码',
        },
        runtime: {
          type: 'string',
          description: '目标运行时名称/ID（当未传 session 时必填）',
        },
        session: {
          type: 'string',
          description: '目标会话名称/ID（传入后支持长任务 DEADLINE_EXCEEDED 自动重连）',
        },
        execution_id: {
          type: 'string',
          description: '可选执行 ID，用于显式续接长任务结果',
        },
        max_retries: {
          type: 'integer',
          default: 5,
          minimum: 0,
          maximum: 30,
          description: '遇到 DEADLINE_EXCEEDED 时的最大重连次数，默认 5',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_transfer_file',
    description:
      '通过运行时代理在本地路径与 Colab 运行时路径间直传文件（上传超过 30MB 自动分片，下载直接拉取）。',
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
          description: '目标运行时名称/ID',
        },
        local_path: {
          type: 'string',
          description: '本地文件绝对或相对路径',
        },
        remote_path: {
          type: 'string',
          description: 'Colab 运行时内路径（如 content/data.tar.gz）',
        },
      },
      required: ['direction', 'runtime', 'local_path', 'remote_path'],
      additionalProperties: false,
    },
  },
  {
    name: 'colab_stop_runtime',
    description:
      '销毁单个指定运行时或通过 stop_all: true 一键清空全部活跃实例，并自动刷新最新算力余额与仪表盘。',
    inputSchema: {
      type: 'object',
      properties: {
        runtime: {
          type: 'string',
          description: '要销毁的运行时名称/ID（当 stop_all 为 false 时必填）',
        },
        stop_all: {
          type: 'boolean',
          default: false,
          description: '是否一键销毁全部活跃运行时，默认 false',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: {
        resourceUri: DASHBOARD_URI,
      },
    },
  },
  {
    name: 'colab_set_credentials',
    description:
      '将 Google Colab 的 access_token（携带 colaboratory 权限）与 quota_project（GCP 项目 ID）持久化保存到 ${PLUGIN_DATA}/auth.json。',
    inputSchema: {
      type: 'object',
      properties: {
        access_token: {
          type: 'string',
          description: '携带 https://www.googleapis.com/auth/colaboratory 权限的 OAuth Bearer Token',
        },
        quota_project: {
          type: 'string',
          description: '已启用 colaboratory.googleapis.com API 的 GCP 项目 ID',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'colab_ui_get_state',
    description: 'UI 面板内部工具：获取当前登录凭证脱敏状态与最新剩余额度快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_start',
    description: 'UI 面板内部工具：启动本地 loopback 回调并生成 Google OAuth 2.0 授权链接。',
    inputSchema: {
      type: 'object',
      properties: {
        client_id: { type: 'string' },
        client_secret: { type: 'string' },
        quota_project: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_status',
    description: 'UI 面板内部工具：查询当前 OAuth 授权进度并在成功后返回最新额度快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_gcloud_login',
    description: 'UI 面板内部工具：从本机 gcloud CLI 一键导入 Access Token 与默认项目。',
    inputSchema: {
      type: 'object',
      properties: {
        quota_project: { type: 'string' },
      },
      additionalProperties: false,
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_clear_credentials',
    description: 'UI 面板内部工具：退出登录并清除本地持久化凭证。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
];

function renderUnicodeBar(balance, maxScale = 100, width = 20) {
  const ratio = Math.max(0, Math.min(1, balance / maxScale));
  const filled = Math.round(ratio * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

function normalizeRuntimesList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.runtimes)) return raw.runtimes;
  if (Array.isArray(raw.items)) return raw.items;
  return [];
}

function extractRuntimeId(rt) {
  if (!rt) return '';
  if (typeof rt === 'string') return rt;
  return String(rt.name || rt.runtime || rt.id || rt.runtimeName || '');
}

function extractRuntimeAccelerator(rt) {
  if (!rt || typeof rt !== 'object') return 'CPU';
  const raw =
    rt.accelerator ||
    rt.acceleratorType ||
    rt.runtimeSpec?.accelerator ||
    rt.runtimeSpec?.acceleratorType ||
    rt.machineSpec?.acceleratorType ||
    'CPU';
  return String(raw).toUpperCase();
}

function matchesAccelerator(rt, target) {
  const accel = extractRuntimeAccelerator(rt);
  const want = String(target || 'L4').toUpperCase();
  if (accel === want) return true;
  if (want === 'CPU') return accel === 'CPU' || accel === 'NONE' || accel === 'ACCELERATOR_TYPE_UNSPECIFIED';
  if (want === 'TPU_V5E1') return accel.includes('TPU') || accel.includes('V5E');
  return accel.includes(want);
}

function extractSubscriptionTier(sub) {
  if (!sub) return 'Unknown';
  if (typeof sub === 'string') return sub;
  return String(
    sub.subscriptionTier ||
      sub.tier ||
      sub.plan ||
      sub.subscription?.tier ||
      sub.subscription?.subscriptionTier ||
      'Standard',
  );
}

function buildEstimatedHours(balance) {
  const safeBal = Math.max(0, Number(balance) || 0);
  return CARD_RATES.map((card) => ({
    id: card.id,
    label: card.label,
    rate: card.rate,
    hours: Number((safeBal / card.rate).toFixed(1)),
  }));
}

async function fetchDashboardSnapshot() {
  const auth = await getCredentialStatus();
  if (!auth.authenticated) {
    return {
      snapshot: {
        auth,
        subscriptionTier: '未登录',
        currentBalance: 0,
        consumptionRateHourly: 0,
        assignmentsCount: 0,
        estimatedHours: buildEstimatedHours(0),
        runtimes: [],
        updatedAt: new Date().toISOString(),
        warning: '尚未登录 Google Colab 账号，请在「账号登录与设置」中完成授权。',
      },
      warnings: ['未登录'],
    };
  }

  const [ccuRes, runtimesRes, subRes] = await Promise.allSettled([
    getCcuInfo(),
    listRuntimes(),
    getSubscription(),
  ]);

  const warnings = [];
  const ccu =
    ccuRes.status === 'fulfilled'
      ? ccuRes.value
      : (warnings.push(`余额查询异常: ${ccuRes.reason?.message || ccuRes.reason}`),
        { currentBalance: 0, consumptionRateHourly: 0, assignmentsCount: 0 });

  const runtimesRaw =
    runtimesRes.status === 'fulfilled'
      ? normalizeRuntimesList(runtimesRes.value)
      : (warnings.push(`实例列表查询异常: ${runtimesRes.reason?.message || runtimesRes.reason}`), []);

  const subscriptionTier =
    subRes.status === 'fulfilled'
      ? extractSubscriptionTier(subRes.value)
      : (warnings.push(`订阅查询异常: ${subRes.reason?.message || subRes.reason}`), 'Unknown');

  const runtimes = runtimesRaw.map((rt) => ({
    name: extractRuntimeId(rt),
    accelerator: extractRuntimeAccelerator(rt),
    state: String(rt.state || rt.status || 'RUNNING'),
  }));

  const estimatedHours = buildEstimatedHours(ccu.currentBalance);
  const snapshot = {
    auth,
    subscriptionTier,
    currentBalance: ccu.currentBalance,
    consumptionRateHourly: ccu.consumptionRateHourly,
    assignmentsCount: ccu.assignmentsCount || runtimes.length,
    estimatedHours,
    runtimes,
    updatedAt: new Date().toISOString(),
    warning: warnings.length > 0 ? warnings.join('；') : undefined,
  };

  return { snapshot, warnings };
}

function formatBalanceText(snapshot, extraPrefix = '') {
  const bar = renderUnicodeBar(snapshot.currentBalance, 100, 20);
  const statusIcon =
    snapshot.currentBalance < 5 ? '[低余额预警]' : snapshot.currentBalance < 20 ? '[中等]' : '[充足]';
  const lines = [];
  if (extraPrefix) lines.push(extraPrefix, '');
  lines.push(`Colab 算力状态（套餐: ${snapshot.subscriptionTier}）`);
  lines.push(`剩余 CCU: ${snapshot.currentBalance.toFixed(2)} ${statusIcon} [${bar}]`);
  lines.push(`消耗速率: ${snapshot.consumptionRateHourly.toFixed(2)} CU/h | 活跃实例: ${snapshot.assignmentsCount} 台`);
  lines.push('');
  lines.push('各卡型预估可用时长:');
  for (const item of snapshot.estimatedHours) {
    lines.push(`  - ${item.label.padEnd(10, ' ')} (~${item.rate} CU/h): 约 ${item.hours.toFixed(1)} 小时`);
  }
  lines.push('');
  if (snapshot.runtimes.length === 0) {
    lines.push('活跃实例: 无');
  } else {
    lines.push('活跃实例:');
    for (const rt of snapshot.runtimes) {
      lines.push(`  - ${rt.name} (${rt.accelerator}, ${rt.state})`);
    }
  }
  if (snapshot.warning) {
    lines.push('', `警告: ${snapshot.warning}`);
  }
  return lines.join('\n');
}

function buildCreateRuntimeParams(accelerator) {
  const norm = String(accelerator || 'L4').toUpperCase();
  const mapping = {
    T4: { accelerator: 'T4', acceleratorType: 'NVIDIA_TESLA_T4' },
    L4: { accelerator: 'L4', acceleratorType: 'NVIDIA_L4' },
    A100: { accelerator: 'A100', acceleratorType: 'NVIDIA_TESLA_A100' },
    TPU_V5E1: { accelerator: 'TPU_V5E1', acceleratorType: 'TPU_V5E1' },
    CPU: { accelerator: 'CPU', acceleratorType: 'CPU' },
  };
  return mapping[norm] || { accelerator: norm };
}

function isDeadlineExceededError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '');
  return code.includes('DEADLINE_EXCEEDED') || /DEADLINE_EXCEEDED/i.test(msg);
}

async function executeWithReconnect({ code, runtime, session, execution_id, max_retries = 5 }) {
  const execId = execution_id || (session ? crypto.randomUUID() : undefined);
  const retries = Math.max(0, Math.min(30, Number(max_retries ?? 5)));
  let attempt = 0;

  while (true) {
    const params = { code };
    if (runtime) params.runtime = runtime;
    if (session) params.session = session;
    if (execId) params.executionId = execId;

    try {
      const result = await executeCode(params);
      return {
        result,
        executionId: execId || null,
        reconnectAttempts: attempt,
      };
    } catch (err) {
      if (session && isDeadlineExceededError(err) && attempt < retries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      throw err;
    }
  }
}

async function handleColabBalance() {
  const { snapshot } = await fetchDashboardSnapshot();
  return {
    content: [{ type: 'text', text: formatBalanceText(snapshot) }],
    structuredContent: snapshot,
  };
}

async function handleColabListSpecs() {
  const specs = await listRuntimeSpecs();
  return {
    content: [{ type: 'text', text: JSON.stringify(specs, null, 2) }],
    structuredContent: typeof specs === 'object' && specs !== null ? specs : { specs },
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
  const created = await createRuntime(buildCreateRuntimeParams(accelerator));
  const runtimeId = extractRuntimeId(created);
  return {
    content: [
      {
        type: 'text',
        text: `已创建 Colab 运行时 (${accelerator}): ${runtimeId || JSON.stringify(created)}`,
      },
    ],
    structuredContent: {
      accelerator,
      runtime: runtimeId,
      raw: created,
    },
  };
}

async function handleColabExec(args = {}) {
  const { code, runtime, session, execution_id, max_retries } = args;
  if (!code || typeof code !== 'string') {
    throw new ColabApiError('参数 code 必须为非空字符串', { code: 'INVALID_ARGUMENT' });
  }
  if (!runtime && !session) {
    throw new ColabApiError('runtime 与 session 至少需要提供一个', { code: 'INVALID_ARGUMENT' });
  }

  const execRes = await executeWithReconnect({
    code,
    runtime,
    session,
    execution_id,
    max_retries,
  });

  return {
    content: [
      {
        type: 'text',
        text:
          typeof execRes.result === 'string'
            ? execRes.result
            : JSON.stringify(execRes, null, 2),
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
  const minBalance = Number.isFinite(Number(args.min_balance)) ? Number(args.min_balance) : 2.0;

  // 1. 查询余额，防止超支
  const ccu = await getCcuInfo();
  if (requestedAccelerator !== 'CPU' && ccu.currentBalance < minBalance) {
    throw new ColabApiError(
      `当前 CCU 余额 (${ccu.currentBalance.toFixed(2)}) 低于设定门槛 (${minBalance.toFixed(2)})，已中止开卡。如需继续请调低 min_balance 或使用 CPU。`,
      { code: 'INSUFFICIENT_BALANCE' },
    );
  }

  let runtimeId = '';
  let actualAccelerator = requestedAccelerator;
  let reused = false;
  let createdByThisCall = false;
  let stopped = false;
  let stopError = null;

  // 2. 尝试复用同规格活跃实例
  if (reuseExisting) {
    const existingList = normalizeRuntimesList(await listRuntimes());
    const matched = existingList.find((rt) => matchesAccelerator(rt, requestedAccelerator));
    if (matched) {
      runtimeId = extractRuntimeId(matched);
      actualAccelerator = extractRuntimeAccelerator(matched);
      reused = true;
    }
  }

  // 3. 若无可复用实例，按需创建（L4 不可用时回退 T4）
  if (!runtimeId) {
    try {
      const created = await createRuntime(buildCreateRuntimeParams(requestedAccelerator));
      runtimeId = extractRuntimeId(created);
      createdByThisCall = Boolean(runtimeId);
    } catch (err) {
      if (requestedAccelerator === 'L4') {
        const fallback = await createRuntime(buildCreateRuntimeParams('T4'));
        runtimeId = extractRuntimeId(fallback);
        actualAccelerator = 'T4';
        createdByThisCall = Boolean(runtimeId);
      } else {
        throw err;
      }
    }
  }

  let sessionId = '';
  let execOutcome = null;
  let execError = null;

  try {
    // 创建会话以支持长任务超时自动重连
    try {
      const sess = await createSession({ runtime: runtimeId });
      sessionId = String(sess?.name || sess?.session || sess?.id || '');
    } catch {
      sessionId = '';
    }

    execOutcome = await executeWithReconnect({
      code,
      runtime: runtimeId,
      session: sessionId || undefined,
      max_retries: 5,
    });
  } catch (err) {
    execError = err;
  } finally {
    // 4. 无论成功与否，按 auto_stop 自动销毁本次新创建的实例
    if (autoStop && createdByThisCall && runtimeId) {
      try {
        await deleteRuntime(runtimeId);
        stopped = true;
      } catch (err) {
        stopError = err?.message || String(err);
      }
    }
  }

  if (execError) {
    const suffix = stopped
      ? `（已自动销毁新创建的运行时 ${runtimeId}）`
      : stopError
        ? `（警告：自动销毁运行时 ${runtimeId} 失败: ${stopError}）`
        : '';
    throw new ColabApiError(`colab_auto_run 执行失败: ${execError.message}${suffix}`, {
      code: execError.code || 'EXEC_ERROR',
      details: { runtimeId, actualAccelerator, reused, stopped, stopError },
    });
  }

  const summary = {
    balanceBefore: ccu.currentBalance,
    runtime: runtimeId,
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
          `Colab 自动执行完成（卡型: ${actualAccelerator} | 实例: ${runtimeId} | ${reused ? '复用现有' : '新创建'} | ${stopped ? '已自动销毁' : '保留运行'}）`,
          '',
          JSON.stringify(execOutcome.result, null, 2),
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

  const stoppedList = [];
  const errors = [];

  if (stopAll) {
    const active = normalizeRuntimesList(await listRuntimes());
    for (const rt of active) {
      const id = extractRuntimeId(rt);
      if (!id) continue;
      try {
        await deleteRuntime(id);
        stoppedList.push(id);
      } catch (err) {
        errors.push(`${id}: ${err.message}`);
      }
    }
  } else {
    await deleteRuntime(targetRuntime);
    stoppedList.push(targetRuntime);
  }

  const { snapshot } = await fetchDashboardSnapshot();
  const prefix =
    stoppedList.length > 0
      ? `已销毁运行时 (${stoppedList.length} 台): ${stoppedList.join(', ')}${errors.length ? `\n部分失败: ${errors.join('; ')}` : ''}`
      : '当前没有需要销毁的活跃运行时。';

  return {
    content: [{ type: 'text', text: formatBalanceText(snapshot, prefix) }],
    structuredContent: {
      ...snapshot,
      stoppedRuntimes: stoppedList,
      stopErrors: errors,
    },
  };
}

async function handleColabSetCredentials(args = {}) {
  const { access_token, quota_project } = args;
  if (!access_token && !quota_project) {
    throw new ColabApiError('access_token 与 quota_project 至少提供一个', {
      code: 'INVALID_ARGUMENT',
    });
  }
  const saved = await saveCredentials({ access_token, quota_project });
  return {
    content: [
      {
        type: 'text',
        text: [
          'Colab 凭证已持久化保存（客户端与 CLI 升级不丢失）：',
          `- 保存路径: ${saved.authPath}`,
          `- Access Token: ${saved.maskedToken}`,
          `- Quota Project: ${saved.quotaProject || '(未设置)'}`,
        ].join('\n'),
      },
    ],
    structuredContent: saved,
  };
}

async function handleColabOpenSettings(args = {}) {
  const { snapshot } = await fetchDashboardSnapshot();
  const initialTab =
    args.tab === 'login' || args.tab === 'overview'
      ? args.tab
      : snapshot.auth?.authenticated
        ? 'overview'
        : 'login';

  return {
    content: [
      {
        type: 'text',
        text: snapshot.auth?.authenticated
          ? formatBalanceText(snapshot, '已打开 Colab Control 设置与剩余额度面板。')
          : '已打开 Colab Control 可视化登录与设置面板（当前未登录，请在界面中完成 Google OAuth 登录、gcloud 导入或手动保存 Token）。',
      },
    ],
    structuredContent: {
      ...snapshot,
      initialTab,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleUiGetState() {
  const { snapshot } = await fetchDashboardSnapshot();
  return {
    content: [{ type: 'text', text: formatBalanceText(snapshot) }],
    structuredContent: {
      ...snapshot,
      oauth: getOAuthSessionStatus(),
    },
  };
}

async function handleUiOAuthStart(args = {}) {
  const started = await startBrowserOAuthLogin({
    client_id: args.client_id,
    client_secret: args.client_secret,
    quota_project: args.quota_project,
  });
  return {
    content: [{ type: 'text', text: `已生成 Google OAuth 授权链接，请在浏览器中完成登录。` }],
    structuredContent: started,
  };
}

async function handleUiOAuthStatus() {
  const oauth = getOAuthSessionStatus();
  if (oauth.status === 'success') {
    const { snapshot } = await fetchDashboardSnapshot();
    return {
      content: [{ type: 'text', text: 'Google OAuth 登录成功，已刷新最新剩余额度。' }],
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

async function handleUiGcloudLogin(args = {}) {
  const imported = await importGcloudCredentials({ quota_project: args.quota_project });
  const { snapshot } = await fetchDashboardSnapshot();
  return {
    content: [
      {
        type: 'text',
        text: `已从本机 gcloud 导入凭证（Project: ${imported.quotaProject || '未设置'}），并刷新最新剩余额度。`,
      },
    ],
    structuredContent: {
      ...snapshot,
      imported,
    },
  };
}

async function handleUiClearCredentials() {
  const cleared = await clearCredentials();
  const { snapshot } = await fetchDashboardSnapshot();
  return {
    content: [{ type: 'text', text: '已退出登录并清除本地持久化凭证。' }],
    structuredContent: {
      ...snapshot,
      cleared,
      initialTab: 'login',
    },
  };
}

async function dispatchToolCall(name, args) {
  switch (name) {
    case 'colab_open_settings':
      return handleColabOpenSettings(args);
    case 'colab_balance':
      return handleColabBalance();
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
    case 'colab_set_credentials':
      return handleColabSetCredentials(args);
    case 'colab_ui_get_state':
      return handleUiGetState();
    case 'colab_ui_oauth_start':
      return handleUiOAuthStart(args);
    case 'colab_ui_oauth_status':
      return handleUiOAuthStatus();
    case 'colab_ui_gcloud_login':
      return handleUiGcloudLogin(args);
    case 'colab_ui_clear_credentials':
      return handleUiClearCredentials();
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
                name: 'Colab Control 算力仪表盘',
                description: 'Google Colab CCU 余额、消耗速率、卡型可用时长与一键启停控制面板',
                mimeType: DASHBOARD_MIME_TYPE,
                _meta: {
                  ui: {
                    prefersBorder: false,
                  },
                },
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
