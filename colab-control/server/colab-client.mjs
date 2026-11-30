import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const COLAB_CCU_URL = 'https://colab.research.google.com/tun/m/ccu-info';
export const COLAB_MCP_URL = 'https://colaboratory.googleapis.com/mcp';
export const CHUNK_THRESHOLD_BYTES = 30 * 1024 * 1024; // 30MB
export const CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16MB

let rpcSeq = 1;

export class ColabApiError extends Error {
  constructor(message, { code = null, status = null, details = null } = {}) {
    super(message);
    this.name = 'ColabApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function getPluginDataDir() {
  const envDir = process.env.PLUGIN_DATA_DIR;
  if (envDir && !isUnresolvedPlaceholder(envDir)) {
    return envDir;
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'plugin-data', 'colab-control');
}

export function getAuthFilePath() {
  return path.join(getPluginDataDir(), 'auth.json');
}

function isUnresolvedPlaceholder(value) {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^\$\{[A-Z0-9_]+\}$/.test(trimmed);
}

function sanitizeCredential(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return isUnresolvedPlaceholder(trimmed) ? '' : trimmed;
}

export function maskToken(token) {
  if (!token) return '(未配置)';
  if (token.length <= 12) return `${token.slice(0, 3)}***`;
  return `${token.slice(0, 6)}...${token.slice(-4)} (len=${token.length})`;
}

export async function loadCredentials() {
  const authPath = getAuthFilePath();
  let fileData = {};
  let fileExists = false;

  try {
    const raw = await fs.readFile(authPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      fileData = parsed;
      fileExists = true;
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      // 文件损坏时退回环境变量
      fileData = {};
    }
  }

  const fileToken = sanitizeCredential(fileData.access_token || fileData.accessToken);
  const envToken = sanitizeCredential(process.env.COLAB_ACCESS_TOKEN);
  const accessToken = fileToken || envToken;

  const fileProject = sanitizeCredential(fileData.quota_project || fileData.quotaProject);
  const envProject = sanitizeCredential(process.env.COLAB_QUOTA_PROJECT);
  const quotaProject = fileProject || envProject;

  return {
    accessToken,
    quotaProject,
    authPath,
    tokenSource: fileToken ? 'auth.json' : envToken ? 'env' : 'none',
    projectSource: fileProject ? 'auth.json' : envProject ? 'env' : 'none',
    fileExists,
  };
}

export async function saveCredentials({ access_token, quota_project } = {}) {
  const authPath = getAuthFilePath();
  const dir = path.dirname(authPath);
  await fs.mkdir(dir, { recursive: true });

  let existing = {};
  try {
    const raw = await fs.readFile(authPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      existing = parsed;
    }
  } catch {
    existing = {};
  }

  const next = { ...existing };
  if (typeof access_token === 'string' && access_token.trim()) {
    next.access_token = access_token.trim();
  }
  if (typeof quota_project === 'string' && quota_project.trim()) {
    next.quota_project = quota_project.trim();
  }
  next.updated_at = new Date().toISOString();

  await fs.writeFile(authPath, `${JSON.stringify(next, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });

  return {
    authPath,
    hasAccessToken: Boolean(next.access_token),
    maskedToken: maskToken(next.access_token),
    quotaProject: next.quota_project || '',
    updatedAt: next.updated_at,
  };
}

export function stripXssiPrefix(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/^\)\]\}'\s*\r?\n?/, '');
}

async function requireCredentials({ requireProject = false } = {}) {
  const creds = await loadCredentials();
  if (!creds.accessToken) {
    throw new ColabApiError(
      '未配置 COLAB_ACCESS_TOKEN。请先调用 colab_set_credentials 保存携带 https://www.googleapis.com/auth/colaboratory 权限的 OAuth Bearer Token，或配置环境变量 COLAB_ACCESS_TOKEN。',
      { code: 'MISSING_CREDENTIALS' },
    );
  }
  if (requireProject && !creds.quotaProject) {
    throw new ColabApiError(
      '未配置 COLAB_QUOTA_PROJECT。请调用 colab_set_credentials 保存已启用 colaboratory.googleapis.com 的 GCP 项目 ID，或配置环境变量 COLAB_QUOTA_PROJECT。',
      { code: 'MISSING_QUOTA_PROJECT' },
    );
  }
  return creds;
}

export async function getCcuInfo() {
  const { accessToken } = await requireCredentials();
  const res = await fetch(COLAB_CCU_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new ColabApiError(
      `查询 Colab CCU 余额失败 (HTTP ${res.status}): ${rawText.slice(0, 400)}`,
      { code: `HTTP_${res.status}`, status: res.status, details: rawText.slice(0, 400) },
    );
  }

  const cleaned = stripXssiPrefix(rawText);
  let data;
  try {
    data = JSON.parse(cleaned);
  } catch (err) {
    throw new ColabApiError(`解析 ccu-info JSON 失败: ${err.message}`, {
      code: 'PARSE_ERROR',
      details: cleaned.slice(0, 400),
    });
  }

  const currentBalance = Number(data.currentBalance ?? data.current_balance ?? 0);
  const consumptionRateHourly = Number(
    data.consumptionRateHourly ?? data.consumption_rate_hourly ?? 0,
  );
  const assignmentsCount = Number(data.assignmentsCount ?? data.assignments_count ?? 0);

  return {
    currentBalance: Number.isFinite(currentBalance) ? currentBalance : 0,
    consumptionRateHourly: Number.isFinite(consumptionRateHourly) ? consumptionRateHourly : 0,
    assignmentsCount: Number.isFinite(assignmentsCount) ? assignmentsCount : 0,
    raw: data,
  };
}

export function parseSseJsonRpc(rawText) {
  const lines = rawText.split(/\r?\n/);
  const payloads = [];
  let dataBuf = [];

  const flush = () => {
    if (dataBuf.length === 0) return;
    const joined = dataBuf.join('\n').trim();
    dataBuf = [];
    if (!joined || joined === '[DONE]') return;
    try {
      payloads.push(JSON.parse(joined));
    } catch {
      // 忽略非 JSON 事件行
    }
  };

  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataBuf.push(line.slice(5).trimStart());
    } else if (line.trim() === '') {
      flush();
    }
  }
  flush();

  if (payloads.length === 0) {
    throw new ColabApiError('SSE 响应中未找到有效的 JSON-RPC 数据', {
      code: 'SSE_PARSE_ERROR',
      details: rawText.slice(0, 400),
    });
  }

  for (let i = payloads.length - 1; i >= 0; i -= 1) {
    if (payloads[i] && (payloads[i].result !== undefined || payloads[i].error !== undefined)) {
      return payloads[i];
    }
  }
  return payloads[payloads.length - 1];
}

function unwrapMcpToolResult(result) {
  if (!result || typeof result !== 'object') return result;
  if (result.structuredContent !== undefined) {
    return result.structuredContent;
  }
  if (Array.isArray(result.content)) {
    const textParts = result.content
      .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text);
    const combined = textParts.join('\n').trim();
    if (!combined) return result;
    try {
      return JSON.parse(combined);
    } catch {
      return { text: combined, content: result.content };
    }
  }
  return result;
}

export async function callColabMcpTool(toolName, args = {}) {
  const { accessToken, quotaProject } = await requireCredentials();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${accessToken}`,
  };
  if (quotaProject) {
    headers['x-goog-user-project'] = quotaProject;
  }

  const body = {
    jsonrpc: '2.0',
    id: rpcSeq++,
    method: 'tools/call',
    params: {
      name: toolName,
      arguments: args,
    },
  };

  const res = await fetch(COLAB_MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();

  if (!res.ok) {
    throw new ColabApiError(
      `调用 Colab MCP 工具 ${toolName} 失败 (HTTP ${res.status}): ${rawText.slice(0, 500)}`,
      { code: `HTTP_${res.status}`, status: res.status, details: rawText.slice(0, 500) },
    );
  }

  let rpcResp;
  if (contentType.includes('text/event-stream') || /^\s*(event:|data:)/m.test(rawText)) {
    rpcResp = parseSseJsonRpc(rawText);
  } else {
    try {
      rpcResp = JSON.parse(stripXssiPrefix(rawText));
    } catch (err) {
      throw new ColabApiError(
        `解析 Colab MCP (${toolName}) 响应失败: ${err.message}`,
        { code: 'PARSE_ERROR', details: rawText.slice(0, 500) },
      );
    }
  }

  if (rpcResp.error) {
    const errCode = rpcResp.error.code || rpcResp.error.status || 'RPC_ERROR';
    const errMsg = rpcResp.error.message || JSON.stringify(rpcResp.error);
    throw new ColabApiError(`Colab MCP 错误 (${toolName}): ${errMsg}`, {
      code: String(errCode),
      details: rpcResp.error,
    });
  }

  const result = rpcResp.result;
  if (result && result.isError) {
    const text = Array.isArray(result.content)
      ? result.content.map((c) => c.text || '').join('\n').trim()
      : JSON.stringify(result);
    const isDeadline = /DEADLINE_EXCEEDED/i.test(text);
    throw new ColabApiError(`Colab 工具 ${toolName} 返回错误: ${text}`, {
      code: isDeadline ? 'DEADLINE_EXCEEDED' : 'TOOL_ERROR',
      details: result,
    });
  }

  return unwrapMcpToolResult(result);
}

export function getSubscription() {
  return callColabMcpTool('get_subscription', {});
}

export function listRuntimeSpecs() {
  return callColabMcpTool('list_runtime_specs', {});
}

export function listRuntimes() {
  return callColabMcpTool('list_runtimes', {});
}

export function getRuntime(runtime) {
  return callColabMcpTool('get_runtime', { runtime });
}

export function createRuntime(params = {}) {
  return callColabMcpTool('create_runtime', params);
}

export function createSession(params = {}) {
  return callColabMcpTool('create_session', params);
}

export function executeCode(params = {}) {
  return callColabMcpTool('execute_code', params);
}

export function deleteRuntime(runtime) {
  return callColabMcpTool('delete_runtime', { runtime });
}

function extractConnectionInfo(runtimeResp) {
  const candidates = [
    runtimeResp?.connectionInfo,
    runtimeResp?.connection_info,
    runtimeResp?.runtime?.connectionInfo,
    runtimeResp?.runtime?.connection_info,
  ];
  for (const info of candidates) {
    if (info && info.url && info.token) {
      return {
        url: String(info.url).replace(/\/+$/, ''),
        token: String(info.token),
      };
    }
  }
  throw new ColabApiError('无法从 get_runtime 响应中获取 connectionInfo.url 或 token', {
    code: 'MISSING_CONNECTION_INFO',
    details: runtimeResp,
  });
}

function encodeRemotePath(remotePath) {
  const cleaned = String(remotePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleaned) {
    throw new ColabApiError('remote_path 不能为空', { code: 'INVALID_ARGUMENT' });
  }
  return cleaned
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export async function uploadFile({ runtime, localPath, remotePath }) {
  const runtimeInfo = await getRuntime(runtime);
  const { url, token } = extractConnectionInfo(runtimeInfo);
  const encodedPath = encodeRemotePath(remotePath);
  const endpoint = `${url}/api/contents/${encodedPath}`;

  const buffer = await fs.readFile(localPath);
  const totalBytes = buffer.byteLength;

  if (totalBytes <= CHUNK_THRESHOLD_BYTES) {
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Colab-Runtime-Proxy-Token': token,
      },
      body: JSON.stringify({
        type: 'file',
        format: 'base64',
        content: buffer.toString('base64'),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new ColabApiError(`上传文件失败 (HTTP ${res.status}): ${errText.slice(0, 400)}`, {
        code: `HTTP_${res.status}`,
        status: res.status,
      });
    }

    return {
      direction: 'upload',
      localPath,
      remotePath,
      bytes: totalBytes,
      chunked: false,
      chunks: 1,
    };
  }

  const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE_BYTES);
  for (let i = 0; i < totalChunks; i += 1) {
    const start = i * CHUNK_SIZE_BYTES;
    const end = Math.min(start + CHUNK_SIZE_BYTES, totalBytes);
    const slice = buffer.subarray(start, end);
    const isLast = i === totalChunks - 1;
    const chunkIndex = isLast ? -1 : i + 1;

    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Colab-Runtime-Proxy-Token': token,
      },
      body: JSON.stringify({
        type: 'file',
        format: 'base64',
        chunk: chunkIndex,
        content: slice.toString('base64'),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new ColabApiError(
        `分片上传失败 (chunk=${chunkIndex}, HTTP ${res.status}): ${errText.slice(0, 400)}`,
        { code: `HTTP_${res.status}`, status: res.status },
      );
    }
  }

  return {
    direction: 'upload',
    localPath,
    remotePath,
    bytes: totalBytes,
    chunked: true,
    chunks: totalChunks,
  };
}

export async function downloadFile({ runtime, remotePath, localPath }) {
  const runtimeInfo = await getRuntime(runtime);
  const { url, token } = extractConnectionInfo(runtimeInfo);
  const encodedPath = encodeRemotePath(remotePath);
  const endpoint = `${url}/files/${encodedPath}`;

  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      'X-Colab-Runtime-Proxy-Token': token,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new ColabApiError(`下载文件失败 (HTTP ${res.status}): ${errText.slice(0, 400)}`, {
      code: `HTTP_${res.status}`,
      status: res.status,
    });
  }

  const arrayBuf = await res.arrayBuffer();
  const data = Buffer.from(arrayBuf);
  await fs.mkdir(path.dirname(path.resolve(localPath)), { recursive: true });
  await fs.writeFile(localPath, data);

  return {
    direction: 'download',
    localPath,
    remotePath,
    bytes: data.byteLength,
  };
}
