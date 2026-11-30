#!/usr/bin/env node
import readline from 'node:readline';
import {
  assignRuntime,
  clearCredentials,
  ColabApiError,
  completeBrowserOAuthManual,
  downloadFile,
  ensureAuthenticated,
  executeCodeOnRuntime,
  getCcuInfo,
  getCredentialStatus,
  getOAuthSessionStatus,
  getUserInfo,
  listAssignments,
  startBrowserOAuthLogin,
  unassignRuntime,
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
  version: '2.1.0',
};

const SUPPORTED_ACCELERATORS = ['T4', 'L4', 'A100', 'H100', 'G4', 'TPU_V5E1', 'TPU_V6E1', 'CPU'];

const TOOLS = [
  {
    name: 'colab_open_settings',
    title: 'Colab 设置与剩余额度',
    description:
      '打开 Colab Control 可视化设置与剩余额度面板，支持零配置浏览器 Google OAuth 一键登录（含自动续期）及实时查看剩余 CCU 额度与活跃实例。',
    inputSchema: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['overview', 'runtimes'],
          description: '可选初始打开的标签页：overview（额度与授权）或 runtimes（实例与算力）',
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
          { type: 'aux_pane', title: 'Colab 算力面板' },
          { type: 'global', title: 'Colab Control' },
        ],
      },
    },
  },
  {
    name: 'colab_login',
    description:
      '触发零配置 Google OAuth 2.0 浏览器登录，等待授权完成后持久化保存凭证（含 refresh_token）并返回账号与剩余 CCU 余额。',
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
    name: 'colab_logout',
    description: '退出当前登录的 Google Colab 账号并清除本地持久化凭证文件。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'colab_balance',
    description:
      '查询 Google Colab 剩余计算单元（CCU）、当前消耗速率、订阅等级与活跃运行时列表，并在支持的界面中渲染原生余额仪表盘。若尚未登录，将自动弹出浏览器完成 OAuth 授权后继续返回结果。',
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
    description: '列出当前账号有资格申请的 Google Colab CPU / GPU / TPU 运行时规格与订阅等级。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'colab_auto_run',
    description:
      '一键自动调度 Colab 算力：未登录自动弹浏览器登录 -> 查余额防超支 -> 优先复用同规格活跃实例或按需创建（默认 L4，不可用时回退 T4）-> 通过原生 WebSocket 远程执行 Python -> 无论成功与否在 finally 中按 auto_stop 自动销毁新开实例。',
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
    description: '按指定卡型手动创建一个 Google Colab 运行时（T4 / L4 / A100 / H100 / G4 / TPU_V5E1 / TPU_V6E1 / CPU）。',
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
          description: '是否请求高内存机型（仅部分卡型支持）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'colab_exec',
    description:
      '在指定的 Colab 运行时中通过原生 Jupyter WebSocket 执行 Python 代码。传入返回的 session (kernelId) 可复用远端状态与变量。',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '要执行的 Python 代码',
        },
        runtime: {
          type: 'string',
          description: '目标运行时 endpoint 名称（不传时默认使用第一个活跃运行时）',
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
          description: '目标运行时 endpoint 名称',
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
          description: '要销毁的运行时 endpoint 名称（当 stop_all 为 false 时必填）',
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
    name: 'colab_ui_get_state',
    description: 'UI 面板内部工具：获取当前登录状态与最新剩余额度快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_start',
    description: 'UI 面板内部工具：启动零配置 Google OAuth 2.0 浏览器登录。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_status',
    description: 'UI 面板内部工具：查询当前 OAuth 授权进度并在成功后返回最新额度快照。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_oauth_complete',
    description: 'UI 面板内部工具：粘贴回调 URL 或授权码手动完成 OAuth 授权并刷新最新额度。',
    inputSchema: {
      type: 'object',
      properties: {
        code_or_url: { type: 'string' },
      },
      required: ['code_or_url'],
      additionalProperties: false,
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'colab_ui_logout',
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

function matchesAccelerator(rt, target) {
  const accel = String(rt?.accelerator || 'NONE').toUpperCase();
  const want = String(target || 'L4').toUpperCase();
  if (accel === want) return true;
  if (want === 'CPU') return accel === 'CPU' || accel === 'NONE';
  if (want === 'TPU_V5E1') return accel === 'V5E1' || accel === 'TPU_V5E1';
  if (want === 'TPU_V6E1') return accel === 'V6E1' || accel === 'TPU_V6E1';
  return accel.includes(want);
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
        currentBalance: 0,
        consumptionRateHourly: 0,
        assignmentsCount: 0,
        estimatedHours: buildEstimatedHours(0),
        runtimes: [],
        updatedAt: new Date().toISOString(),
        warning: '尚未登录 Google Colab 账号，点击「一键打开浏览器登录」即可自动完成授权。',
      },
      warnings: ['未登录'],
    };
  }

  const [ccuRes, assignRes, userInfoRes] = await Promise.allSettled([
    getCcuInfo({ interactive }),
    listAssignments({ interactive }),
    getUserInfo({ interactive }),
  ]);

  const warnings = [];
  const ccu =
    ccuRes.status === 'fulfilled'
      ? ccuRes.value
      : (warnings.push(`余额查询异常: ${ccuRes.reason?.message || ccuRes.reason}`),
        { currentBalance: 0, consumptionRateHourly: 0, assignmentsCount: 0 });

  const runtimes =
    assignRes.status === 'fulfilled'
      ? assignRes.value.map((item) => ({
          endpoint: item.endpoint,
          name: item.endpoint,
          accelerator: item.accelerator === 'NONE' ? 'CPU' : item.accelerator,
          machineShape: item.machineShape,
          state: 'RUNNING',
        }))
      : (warnings.push(`实例列表查询异常: ${assignRes.reason?.message || assignRes.reason}`), []);

  const subscriptionTier =
    userInfoRes.status === 'fulfilled'
      ? userInfoRes.value.subscriptionTier
      : 'Standard';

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
  const accountLabel = snapshot.auth?.email ? ` | 账号: ${snapshot.auth.email}` : '';
  lines.push(`Colab 算力状态（套餐: ${snapshot.subscriptionTier}${accountLabel}）`);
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
      lines.push(`  - ${rt.endpoint} (${rt.accelerator}, ${rt.state})`);
    }
  }
  if (snapshot.warning) {
    lines.push('', `警告: ${snapshot.warning}`);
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
          ? formatBalanceText(snapshot, '已打开 Colab Control 算力面板。')
          : '已打开 Colab Control 算力面板（当前未登录，点击「1. 发起 Google 授权」即可拉起浏览器完成授权）。',
      },
    ],
    structuredContent: {
      ...snapshot,
      initialTab,
      oauth: getOAuthSessionStatus(),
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
        text: formatBalanceText(
          snapshot,
          `Google Colab 登录成功${loginRes.email ? `（${loginRes.email}）` : ''}，凭证已自动持久化。`,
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
    content: [{ type: 'text', text: `已退出登录并清除本地凭证 (${cleared.authPath})。` }],
    structuredContent: cleared,
  };
}

async function handleColabBalance() {
  const { snapshot } = await fetchDashboardSnapshot({ interactive: true });
  return {
    content: [{ type: 'text', text: formatBalanceText(snapshot) }],
    structuredContent: snapshot,
  };
}

async function handleColabListSpecs() {
  await ensureAuthenticated();
  let userInfo;
  try {
    userInfo = await getUserInfo({ interactive: true });
  } catch (err) {
    const ccu = await getCcuInfo({ interactive: true });
    const fallback = {
      subscriptionTier: 'Unknown',
      currentBalance: ccu.currentBalance,
      eligibleAccelerators: [
        { variant: 'DEFAULT', models: ['CPU'] },
        { variant: 'GPU', models: ['T4', 'L4', 'A100'] },
        { variant: 'TPU', models: ['V5E1'] },
      ],
      note: `user-info 接口暂不可用 (${err.message})，已返回常用规格参考。`,
    };
    return {
      content: [{ type: 'text', text: JSON.stringify(fallback, null, 2) }],
      structuredContent: fallback,
    };
  }

  return {
    content: [{ type: 'text', text: JSON.stringify(userInfo, null, 2) }],
    structuredContent: userInfo,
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
  const created = await assignRuntime({ accelerator, highMem });
  return {
    content: [
      {
        type: 'text',
        text: `已创建 Colab 运行时 (${created.accelerator}): ${created.endpoint}`,
      },
    ],
    structuredContent: {
      accelerator: created.accelerator,
      runtime: created.endpoint,
      reusedByAssign: created.reusedByAssign,
    },
  };
}

function formatExecOutput(execRes) {
  const parts = [];
  if (execRes.stdout) parts.push(execRes.stdout.trimEnd());
  if (execRes.results?.length) parts.push(execRes.results.join('\n'));
  if (execRes.stderr) parts.push(`[stderr]\n${execRes.stderr.trimEnd()}`);
  if (execRes.errors?.length) {
    parts.push(
      ...execRes.errors.map((e) => e.traceback || `${e.ename}: ${e.evalue}`),
    );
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
  const minBalance = Number.isFinite(Number(args.min_balance)) ? Number(args.min_balance) : 2.0;

  // 1. 确保已登录（未登录自动弹浏览器）
  await ensureAuthenticated();

  // 2. 查询余额，防止超支
  const ccu = await getCcuInfo({ interactive: true });
  if (requestedAccelerator !== 'CPU' && ccu.currentBalance < minBalance) {
    throw new ColabApiError(
      `当前 CCU 余额 (${ccu.currentBalance.toFixed(2)}) 低于设定门槛 (${minBalance.toFixed(2)})，已中止开卡。如需继续请调低 min_balance 或使用 CPU。`,
      { code: 'INSUFFICIENT_BALANCE' },
    );
  }

  let runtimeEndpoint = '';
  let actualAccelerator = requestedAccelerator;
  let reused = false;
  let createdByThisCall = false;
  let stopped = false;
  let stopError = null;

  // 3. 优先复用同规格活跃实例
  if (reuseExisting) {
    const existingList = await listAssignments({ interactive: true });
    const matched = existingList.find((rt) => matchesAccelerator(rt, requestedAccelerator));
    if (matched) {
      runtimeEndpoint = matched.endpoint;
      actualAccelerator = matched.accelerator === 'NONE' ? 'CPU' : matched.accelerator;
      reused = true;
    }
  }

  // 4. 若无可复用实例，按需创建（L4 不可用时回退 T4）
  if (!runtimeEndpoint) {
    try {
      const created = await assignRuntime({ accelerator: requestedAccelerator });
      runtimeEndpoint = created.endpoint;
      actualAccelerator = created.accelerator;
      createdByThisCall = !created.reusedByAssign;
      reused = Boolean(created.reusedByAssign);
    } catch (err) {
      if (requestedAccelerator === 'L4') {
        const fallback = await assignRuntime({ accelerator: 'T4' });
        runtimeEndpoint = fallback.endpoint;
        actualAccelerator = fallback.accelerator;
        createdByThisCall = !fallback.reusedByAssign;
        reused = Boolean(fallback.reusedByAssign);
      } else {
        throw err;
      }
    }
  }

  let execOutcome = null;
  let execError = null;

  try {
    execOutcome = await executeCodeOnRuntime({
      runtime: runtimeEndpoint,
      code,
      timeoutMs: 180_000,
    });
  } catch (err) {
    execError = err;
  } finally {
    // 5. 无论成功与否，按 auto_stop 自动销毁本次新创建的实例
    if (autoStop && createdByThisCall && runtimeEndpoint) {
      try {
        await unassignRuntime(runtimeEndpoint);
        stopped = true;
      } catch (err) {
        stopError = err?.message || String(err);
      }
    }
  }

  if (execError) {
    const suffix = stopped
      ? `（已自动销毁新创建的运行时 ${runtimeEndpoint}）`
      : stopError
        ? `（警告：自动销毁运行时 ${runtimeEndpoint} 失败: ${stopError}）`
        : '';
    throw new ColabApiError(`colab_auto_run 执行失败: ${execError.message}${suffix}`, {
      code: execError.code || 'EXEC_ERROR',
      details: { runtime: runtimeEndpoint, actualAccelerator, reused, stopped, stopError },
    });
  }

  const summary = {
    balanceBefore: ccu.currentBalance,
    runtime: runtimeEndpoint,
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
          `Colab 自动执行完成（卡型: ${actualAccelerator} | 实例: ${runtimeEndpoint} | ${reused ? '复用现有' : '新创建'} | ${stopped ? '已自动销毁' : '保留运行'}）`,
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
    const active = await listAssignments({ interactive: true });
    for (const rt of active) {
      if (!rt.endpoint) continue;
      try {
        await unassignRuntime(rt.endpoint);
        stoppedList.push(rt.endpoint);
      } catch (err) {
        errors.push(`${rt.endpoint}: ${err.message}`);
      }
    }
  } else {
    await unassignRuntime(targetRuntime);
    stoppedList.push(targetRuntime);
  }

  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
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

async function handleUiGetState() {
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: formatBalanceText(snapshot) }],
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
    content: [{ type: 'text', text: '已生成 Google OAuth 授权链接，请由宿主拉起浏览器完成授权。' }],
    structuredContent: started,
  };
}

async function handleUiOAuthComplete(args = {}) {
  await completeBrowserOAuthManual(args.code_or_url);
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
  return {
    content: [{ type: 'text', text: 'Google OAuth 授权已完成，已刷新最新剩余额度。' }],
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

async function handleUiLogout() {
  const cleared = await clearCredentials();
  const { snapshot } = await fetchDashboardSnapshot({ interactive: false });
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
    case 'colab_login':
      return handleColabLogin();
    case 'colab_logout':
      return handleColabLogout();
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
    case 'colab_ui_get_state':
      return handleUiGetState();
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
                name: 'Colab Control 设置与算力仪表盘',
                description: 'Google Colab 零配置登录、CCU 余额、消耗速率、卡型可用时长与一键启停控制面板',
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
