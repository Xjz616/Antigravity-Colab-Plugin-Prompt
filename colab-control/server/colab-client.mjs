import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const COLAB_CCU_URL = 'https://colab.research.google.com/tun/m/ccu-info';
export const COLAB_MCP_URL = 'https://colaboratory.googleapis.com/mcp';
export const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/colaboratory',
  'https://www.googleapis.com/auth/cloud-platform',
];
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

  const refreshToken = sanitizeCredential(fileData.refresh_token || fileData.refreshToken);
  const oauthClientId = sanitizeCredential(
    fileData.oauth_client_id || fileData.oauthClientId || process.env.COLAB_OAUTH_CLIENT_ID,
  );
  const oauthClientSecret = sanitizeCredential(
    fileData.oauth_client_secret || fileData.oauthClientSecret || process.env.COLAB_OAUTH_CLIENT_SECRET,
  );
  const expiresAt = typeof fileData.expires_at === 'string' ? fileData.expires_at : '';
  const accountEmail = sanitizeCredential(fileData.account_email || fileData.accountEmail);

  return {
    accessToken,
    quotaProject,
    refreshToken,
    oauthClientId,
    oauthClientSecret,
    expiresAt,
    accountEmail,
    authPath,
    tokenSource: fileToken ? 'auth.json' : envToken ? 'env' : 'none',
    projectSource: fileProject ? 'auth.json' : envProject ? 'env' : 'none',
    fileExists,
  };
}

export async function getCredentialStatus() {
  const creds = await loadCredentials();
  const expiresMs = creds.expiresAt ? Date.parse(creds.expiresAt) : NaN;
  const isExpired = Number.isFinite(expiresMs) ? expiresMs <= Date.now() : false;
  return {
    authenticated: Boolean(creds.accessToken),
    maskedToken: maskToken(creds.accessToken),
    tokenSource: creds.tokenSource,
    quotaProject: creds.quotaProject,
    projectSource: creds.projectSource,
    hasRefreshToken: Boolean(creds.refreshToken),
    oauthClientId: creds.oauthClientId,
    hasOauthClientSecret: Boolean(creds.oauthClientSecret),
    expiresAt: creds.expiresAt || null,
    isExpired,
    accountEmail: creds.accountEmail || null,
    authPath: creds.authPath,
  };
}

export async function saveCredentials({
  access_token,
  quota_project,
  refresh_token,
  oauth_client_id,
  oauth_client_secret,
  expires_at,
  account_email,
} = {}) {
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
  if (typeof quota_project === 'string') {
    const trimmed = quota_project.trim();
    if (trimmed) next.quota_project = trimmed;
  }
  if (typeof refresh_token === 'string' && refresh_token.trim()) {
    next.refresh_token = refresh_token.trim();
  }
  if (typeof oauth_client_id === 'string' && oauth_client_id.trim()) {
    next.oauth_client_id = oauth_client_id.trim();
  }
  if (typeof oauth_client_secret === 'string' && oauth_client_secret.trim()) {
    next.oauth_client_secret = oauth_client_secret.trim();
  }
  if (typeof expires_at === 'string' && expires_at.trim()) {
    next.expires_at = expires_at.trim();
  }
  if (typeof account_email === 'string' && account_email.trim()) {
    next.account_email = account_email.trim();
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
    hasRefreshToken: Boolean(next.refresh_token),
    oauthClientId: next.oauth_client_id || '',
    expiresAt: next.expires_at || null,
    updatedAt: next.updated_at,
  };
}

export async function clearCredentials() {
  const authPath = getAuthFilePath();
  try {
    await fs.unlink(authPath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  return { cleared: true, authPath };
}

async function refreshAccessTokenIfNeeded(creds) {
  if (!creds.refreshToken || !creds.oauthClientId || !creds.expiresAt) {
    return creds;
  }
  const expiresMs = Date.parse(creds.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs - Date.now() > 60_000) {
    return creds;
  }

  const form = new URLSearchParams({
    client_id: creds.oauthClientId,
    refresh_token: creds.refreshToken,
    grant_type: 'refresh_token',
  });
  if (creds.oauthClientSecret) {
    form.set('client_secret', creds.oauthClientSecret);
  }

  try {
    const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) return creds;
    const data = await res.json();
    if (!data.access_token) return creds;
    const nextExpires = data.expires_in
      ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
      : '';
    await saveCredentials({
      access_token: data.access_token,
      expires_at: nextExpires || undefined,
    });
    return { ...creds, accessToken: data.access_token, expiresAt: nextExpires || creds.expiresAt };
  } catch {
    return creds;
  }
}

let activeOAuthSession = {
  status: 'idle',
  authUrl: null,
  error: null,
  startedAt: null,
  completedAt: null,
  server: null,
  timer: null,
};

function closeActiveOAuthServer() {
  if (activeOAuthSession.timer) {
    clearTimeout(activeOAuthSession.timer);
    activeOAuthSession.timer = null;
  }
  if (activeOAuthSession.server) {
    try {
      activeOAuthSession.server.close();
    } catch {
      // ignore
    }
    activeOAuthSession.server = null;
  }
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function getOAuthSessionStatus() {
  return {
    status: activeOAuthSession.status,
    authUrl: activeOAuthSession.authUrl,
    error: activeOAuthSession.error,
    startedAt: activeOAuthSession.startedAt,
    completedAt: activeOAuthSession.completedAt,
  };
}

export async function startBrowserOAuthLogin({ client_id, client_secret, quota_project } = {}) {
  const existing = await loadCredentials();
  const clientId = sanitizeCredential(client_id) || existing.oauthClientId;
  const clientSecret = sanitizeCredential(client_secret) || existing.oauthClientSecret;
  const quotaProject = sanitizeCredential(quota_project) || existing.quotaProject;

  if (!clientId) {
    throw new ColabApiError(
      '请先填入 Google OAuth Client ID（在 Google Cloud Console 创建「桌面应用 / Desktop app」类型的 OAuth 2.0 客户端 ID）。',
      { code: 'MISSING_OAUTH_CLIENT_ID' },
    );
  }

  await saveCredentials({
    oauth_client_id: clientId,
    oauth_client_secret: clientSecret || undefined,
    quota_project: quotaProject || undefined,
  });

  closeActiveOAuthServer();

  const state = base64Url(crypto.randomBytes(24));
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }

        const errParam = reqUrl.searchParams.get('error');
        const retState = reqUrl.searchParams.get('state');
        const code = reqUrl.searchParams.get('code');

        if (errParam) {
          activeOAuthSession.status = 'error';
          activeOAuthSession.error = `Google OAuth 授权被拒绝或失败: ${errParam}`;
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<html><body style="font-family:sans-serif;padding:32px"><h2>授权未完成</h2><p>请关闭此页面并返回 Antigravity 查看错误信息。</p></body></html>');
          closeActiveOAuthServer();
          return;
        }

        if (!code || retState !== state) {
          activeOAuthSession.status = 'error';
          activeOAuthSession.error = 'OAuth 回调 state 校验失败或缺少授权码';
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<html><body style="font-family:sans-serif;padding:32px"><h2>授权校验失败</h2><p>请返回 Antigravity 重新发起登录。</p></body></html>');
          closeActiveOAuthServer();
          return;
        }

        const addr = server.address();
        const redirectUri = `http://127.0.0.1:${addr.port}/callback`;
        const form = new URLSearchParams({
          code,
          client_id: clientId,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier,
        });
        if (clientSecret) {
          form.set('client_secret', clientSecret);
        }

        const tokenRes = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        });
        const tokenData = await tokenRes.json().catch(() => ({}));

        if (!tokenRes.ok || !tokenData.access_token) {
          const msg = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
          activeOAuthSession.status = 'error';
          activeOAuthSession.error = `换取 Access Token 失败: ${msg}`;
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<html><body style="font-family:sans-serif;padding:32px"><h2>换取 Token 失败</h2><p>${msg}</p></body></html>`);
          closeActiveOAuthServer();
          return;
        }

        const expiresAt = tokenData.expires_in
          ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
          : '';

        await saveCredentials({
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token || undefined,
          expires_at: expiresAt || undefined,
          oauth_client_id: clientId,
          oauth_client_secret: clientSecret || undefined,
          quota_project: quotaProject || undefined,
        });

        activeOAuthSession.status = 'success';
        activeOAuthSession.error = null;
        activeOAuthSession.completedAt = new Date().toISOString();

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<html><body style="font-family:system-ui,sans-serif;padding:40px;text-align:center;background:#0d1117;color:#e6edf3">' +
            '<h2 style="color:#3fb950">Colab Control 登录成功</h2>' +
            '<p>凭证已持久化保存到 Antigravity 插件数据目录，现在可以关闭此浏览器标签页并返回 Antigravity。</p>' +
            '</body></html>',
        );
        closeActiveOAuthServer();
      } catch (err) {
        activeOAuthSession.status = 'error';
        activeOAuthSession.error = err?.message || String(err);
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Error');
        closeActiveOAuthServer();
      }
    });

    server.on('error', (err) => {
      closeActiveOAuthServer();
      reject(new ColabApiError(`启动本地 OAuth 回调服务失败: ${err.message}`, { code: 'OAUTH_SERVER_ERROR' }));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: GOOGLE_OAUTH_SCOPES.join(' '),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      });
      const authUrl = `${GOOGLE_OAUTH_AUTH_URL}?${params.toString()}`;

      activeOAuthSession = {
        status: 'pending',
        authUrl,
        error: null,
        startedAt: new Date().toISOString(),
        completedAt: null,
        server,
        timer: setTimeout(() => {
          if (activeOAuthSession.status === 'pending') {
            activeOAuthSession.status = 'error';
            activeOAuthSession.error = 'OAuth 登录超时（3 分钟未完成授权），请重试。';
          }
          closeActiveOAuthServer();
        }, 3 * 60 * 1000),
      };

      resolve({
        status: 'pending',
        authUrl,
        redirectUri,
      });
    });
  });
}

export async function importGcloudCredentials({ quota_project } = {}) {
  const gcloudCmd = process.platform === 'win32' ? 'gcloud.cmd' : 'gcloud';
  let token = '';
  try {
    const { stdout } = await execFileAsync(
      gcloudCmd,
      ['auth', 'print-access-token'],
      { timeout: 15_000, windowsHide: true },
    );
    token = String(stdout || '').trim();
  } catch (err) {
    throw new ColabApiError(
      `无法通过本地 gcloud 获取 Token（请确认已安装 gcloud 并执行过 gcloud auth login --enable-gdrive-access 或授权 colaboratory scope）: ${err.message}`,
      { code: 'GCLOUD_ERROR' },
    );
  }

  if (!token) {
    throw new ColabApiError('gcloud 返回的 Access Token 为空', { code: 'GCLOUD_EMPTY_TOKEN' });
  }

  let project = sanitizeCredential(quota_project);
  if (!project) {
    try {
      const { stdout } = await execFileAsync(
        gcloudCmd,
        ['config', 'get-value', 'project'],
        { timeout: 10_000, windowsHide: true },
      );
      const detected = String(stdout || '').trim();
      if (detected && detected !== '(unset)') {
        project = detected;
      }
    } catch {
      // 忽略项目探测失败
    }
  }

  const saved = await saveCredentials({
    access_token: token,
    quota_project: project || undefined,
  });

  return {
    ...saved,
    importedFrom: 'gcloud',
  };
}

export function stripXssiPrefix(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/^\)\]\}'\s*\r?\n?/, '');
}

async function requireCredentials({ requireProject = false } = {}) {
  let creds = await loadCredentials();
  creds = await refreshAccessTokenIfNeeded(creds);
  if (!creds.accessToken) {
    throw new ColabApiError(
      '未配置 COLAB_ACCESS_TOKEN。请在 Colab 设置页中通过浏览器 OAuth 登录、gcloud 导入或手动保存 Token。',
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
