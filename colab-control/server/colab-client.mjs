import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const COLAB_DOMAIN = 'https://colab.research.google.com';
export const COLAB_GAPI_DOMAIN = 'https://colab.pa.googleapis.com';
export const TUN_ENDPOINT = '/tun/m';
export const COLAB_CCU_URL = `${COLAB_DOMAIN}${TUN_ENDPOINT}/ccu-info`;
export const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';

// 与 googlecolab/google-colab-cli 同款的公开桌面端 OAuth 2.0 客户端配置
export const PUBLIC_OAUTH_CONFIG = {
  client_id: '764086051850-6qr4p6gpi6hn506pt8ejuq83di341hur.apps.googleusercontent.com',
  client_secret: 'd-FL95Q19q7MQmFpd7hHD0Ty',
  auth_uri: 'https://accounts.google.com/o/oauth2/auth',
  token_uri: 'https://oauth2.googleapis.com/token',
  scopes: [
    'https://www.googleapis.com/auth/colaboratory',
    'https://www.googleapis.com/auth/userinfo.email',
    'openid',
  ],
};

export const CHUNK_THRESHOLD_BYTES = 30 * 1024 * 1024; // 30MB
export const CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16MB
export const DEFAULT_OAUTH_TIMEOUT_MS = 180_000;

export class ColabApiError extends Error {
  constructor(message, { code = null, status = null, details = null } = {}) {
    super(message);
    this.name = 'ColabApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function isUnresolvedPlaceholder(value) {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^\$\{[A-Z0-9_]+\}$/.test(trimmed);
}

function sanitizeString(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return isUnresolvedPlaceholder(trimmed) ? '' : trimmed;
}

export function getPluginDataDir() {
  const envDir = process.env.PLUGIN_DATA_DIR || process.env.PLUGIN_DATA;
  if (envDir && !isUnresolvedPlaceholder(envDir)) {
    return envDir.trim();
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'colab-control');
}

export function getAuthFilePath() {
  return path.join(getPluginDataDir(), 'auth.json');
}

export function maskToken(token) {
  if (!token) return '(未配置)';
  if (token.length <= 12) return `${token.slice(0, 3)}***`;
  return `${token.slice(0, 6)}...${token.slice(-4)} (len=${token.length})`;
}

export function stripXssiPrefix(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/^\)\]\}'\s*\r?\n?/, '');
}

export function uuidToWebSafeBase64(uuidVal = crypto.randomUUID()) {
  const uuidStr = String(uuidVal);
  const transformed = uuidStr.replace(/-/g, '_');
  const padding = '.'.repeat(Math.max(0, 44 - uuidStr.length));
  return transformed + padding;
}

export function buildWindowsStartCommand(url) {
  const safeUrl = String(url).replace(/["\r\n]/g, '');
  return `start "" "${safeUrl}"`;
}

export function openBrowserUrl(url) {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd.exe', ['/d', '/s', '/c', buildWindowsStartCommand(url)], {
        windowsVerbatimArguments: true,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return true;
    }
    if (process.platform === 'darwin') {
      const child = spawn('open', [url], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return true;
    }
    const child = spawn('xdg-open', [url], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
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
    if (!err || err.code !== 'ENOENT') {
      fileData = {};
    }
  }

  return {
    accessToken: sanitizeString(fileData.access_token || fileData.accessToken),
    refreshToken: sanitizeString(fileData.refresh_token || fileData.refreshToken),
    expiresAt: typeof fileData.expires_at === 'string' ? fileData.expires_at : '',
    scope: typeof fileData.scope === 'string' ? fileData.scope : '',
    email: sanitizeString(fileData.email || fileData.account_email),
    updatedAt: typeof fileData.updated_at === 'string' ? fileData.updated_at : '',
    authPath,
    fileExists,
  };
}

export async function getCredentialStatus() {
  const creds = await loadCredentials();
  const expiresMs = creds.expiresAt ? Date.parse(creds.expiresAt) : NaN;
  const isExpired = Number.isFinite(expiresMs) ? expiresMs <= Date.now() : false;
  return {
    authenticated: Boolean(creds.accessToken || creds.refreshToken),
    hasAccessToken: Boolean(creds.accessToken),
    maskedToken: maskToken(creds.accessToken),
    hasRefreshToken: Boolean(creds.refreshToken),
    expiresAt: creds.expiresAt || null,
    isExpired,
    email: creds.email || null,
    scope: creds.scope || null,
    updatedAt: creds.updatedAt || null,
    authPath: creds.authPath,
  };
}

export async function saveCredentials({
  access_token,
  refresh_token,
  expires_at,
  scope,
  email,
} = {}) {
  const authPath = getAuthFilePath();
  await fs.mkdir(path.dirname(authPath), { recursive: true });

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
  if (typeof refresh_token === 'string' && refresh_token.trim()) {
    next.refresh_token = refresh_token.trim();
  }
  if (typeof expires_at === 'string' && expires_at.trim()) {
    next.expires_at = expires_at.trim();
  }
  if (typeof scope === 'string' && scope.trim()) {
    next.scope = scope.trim();
  }
  if (typeof email === 'string' && email.trim()) {
    next.email = email.trim();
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
    hasRefreshToken: Boolean(next.refresh_token),
    expiresAt: next.expires_at || null,
    email: next.email || null,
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

let activeRefreshPromise = null;

export async function refreshAccessToken() {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    const creds = await loadCredentials();
    if (!creds.refreshToken) {
      return null;
    }

    const form = new URLSearchParams({
      client_id: PUBLIC_OAUTH_CONFIG.client_id,
      client_secret: PUBLIC_OAUTH_CONFIG.client_secret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch(PUBLIC_OAUTH_CONFIG.token_uri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json().catch(() => null);
    if (!data || !data.access_token) {
      return null;
    }

    const expiresAt = data.expires_in
      ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
      : '';

    let email = creds.email;
    if (!email) {
      email = await fetchGoogleUserEmail(data.access_token);
    }

    await saveCredentials({
      access_token: data.access_token,
      refresh_token: data.refresh_token || creds.refreshToken,
      expires_at: expiresAt || undefined,
      scope: data.scope || creds.scope || undefined,
      email: email || undefined,
    });

    return data.access_token;
  })().finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
}

async function fetchGoogleUserEmail(accessToken) {
  try {
    const res = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return '';
    const info = await res.json();
    return typeof info?.email === 'string' ? info.email.trim() : '';
  } catch {
    return '';
  }
}

let activeOAuthFlow = null;
let oauthStateSnapshot = {
  status: 'idle',
  authUrl: null,
  error: null,
  email: null,
  startedAt: null,
  completedAt: null,
};

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function getOAuthSessionStatus() {
  return { ...oauthStateSnapshot };
}

export async function startBrowserOAuthLogin({
  autoOpen = true,
  waitForCompletion = true,
  timeoutMs = DEFAULT_OAUTH_TIMEOUT_MS,
} = {}) {
  if (activeOAuthFlow) {
    if (waitForCompletion) {
      return activeOAuthFlow.completionPromise;
    }
    return {
      status: oauthStateSnapshot.status,
      authUrl: oauthStateSnapshot.authUrl,
      browserOpened: activeOAuthFlow.browserOpened,
    };
  }

  const state = base64Url(crypto.randomBytes(24));
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  let server = null;
  let timer = null;
  let activeRedirectUri = '';
  let resolveCompletion;
  let rejectCompletion;

  const completionPromise = new Promise((resolve, reject) => {
    resolveCompletion = resolve;
    rejectCompletion = reject;
  });

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (server) {
      try {
        server.close();
      } catch {
        // ignore
      }
      server = null;
    }
    activeOAuthFlow = null;
  };

  const exchangeCode = async (code, redirectUriOverride) => {
    const redirectUri = redirectUriOverride || activeRedirectUri;
    const form = new URLSearchParams({
      code,
      client_id: PUBLIC_OAUTH_CONFIG.client_id,
      client_secret: PUBLIC_OAUTH_CONFIG.client_secret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });

    const tokenRes = await fetch(PUBLIC_OAUTH_CONFIG.token_uri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || !tokenData.access_token) {
      const detail = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
      const msg = `换取 Access Token 失败: ${detail}`;
      oauthStateSnapshot = {
        ...oauthStateSnapshot,
        status: 'error',
        error: msg,
      };
      cleanup();
      const err = new ColabApiError(msg, { code: 'OAUTH_TOKEN_ERROR' });
      rejectCompletion(err);
      throw err;
    }

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
      : '';
    const email = await fetchGoogleUserEmail(tokenData.access_token);

    const saved = await saveCredentials({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || undefined,
      expires_at: expiresAt || undefined,
      scope: tokenData.scope || PUBLIC_OAUTH_CONFIG.scopes.join(' '),
      email: email || undefined,
    });

    oauthStateSnapshot = {
      status: 'success',
      authUrl: oauthStateSnapshot.authUrl,
      error: null,
      email: saved.email,
      startedAt: oauthStateSnapshot.startedAt,
      completedAt: new Date().toISOString(),
    };

    const result = {
      status: 'success',
      accessToken: tokenData.access_token,
      email: saved.email,
      expiresAt: saved.expiresAt,
      authPath: saved.authPath,
    };
    cleanup();
    resolveCompletion(result);
    return result;
  };

  const flowInfo = await new Promise((resolveStart, rejectStart) => {
    server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/' && reqUrl.pathname !== '/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }

        const errParam = reqUrl.searchParams.get('error');
        const retState = reqUrl.searchParams.get('state');
        const code = reqUrl.searchParams.get('code');

        if (errParam) {
          const msg = `Google OAuth 授权被拒绝或失败: ${errParam}`;
          oauthStateSnapshot = {
            ...oauthStateSnapshot,
            status: 'error',
            error: msg,
          };
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:system-ui,sans-serif;padding:40px;text-align:center">' +
              '<h2 style="color:#cf222e">授权未完成</h2><p>请关闭此标签页并返回 Antigravity。</p></body></html>',
          );
          cleanup();
          rejectCompletion(new ColabApiError(msg, { code: 'OAUTH_DENIED' }));
          return;
        }

        if (!code) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Missing authorization code');
          return;
        }

        if (retState !== state) {
          const msg = 'OAuth 回调 state 校验失败';
          oauthStateSnapshot = {
            ...oauthStateSnapshot,
            status: 'error',
            error: msg,
          };
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:system-ui,sans-serif;padding:40px;text-align:center">' +
              '<h2 style="color:#cf222e">状态校验失败</h2><p>请返回 Antigravity 重新发起登录。</p></body></html>',
          );
          cleanup();
          rejectCompletion(new ColabApiError(msg, { code: 'OAUTH_STATE_MISMATCH' }));
          return;
        }

        const addr = server.address();
        const redirectUri = `http://127.0.0.1:${addr.port}`;
        const result = await exchangeCode(code, redirectUri);

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<html><body style="font-family:system-ui,sans-serif;padding:48px;text-align:center;background:#0d1117;color:#e6edf3">' +
            '<h2 style="color:#3fb950">Colab Control 登录成功</h2>' +
            `<p>${result.email ? `账号 ${result.email} 已授权，` : ''}凭证已持久化保存至插件数据目录。</p>` +
            '<p style="color:#8b949e">现在可以关闭此浏览器标签页并返回 Antigravity。</p>' +
            '</body></html>',
        );
      } catch (err) {
        const msg = err?.message || String(err);
        oauthStateSnapshot = {
          ...oauthStateSnapshot,
          status: 'error',
          error: msg,
        };
        try {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Internal Error');
        } catch {
          // ignore
        }
        cleanup();
        rejectCompletion(err instanceof Error ? err : new ColabApiError(msg, { code: 'OAUTH_INTERNAL_ERROR' }));
      }
    });

    server.on('error', (err) => {
      cleanup();
      const apiErr = new ColabApiError(`启动本地 OAuth 回调服务失败: ${err.message}`, {
        code: 'OAUTH_SERVER_ERROR',
      });
      rejectStart(apiErr);
      rejectCompletion(apiErr);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const redirectUri = `http://127.0.0.1:${addr.port}`;
      activeRedirectUri = redirectUri;
      const params = new URLSearchParams({
        client_id: PUBLIC_OAUTH_CONFIG.client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: PUBLIC_OAUTH_CONFIG.scopes.join(' '),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      });
      const authUrl = `${PUBLIC_OAUTH_CONFIG.auth_uri}?${params.toString()}`;
      const browserOpened = autoOpen ? openBrowserUrl(authUrl) : false;
      process.stderr.write(`[colab-control] OAuth URL: ${authUrl}\n`);

      oauthStateSnapshot = {
        status: 'pending',
        authUrl,
        error: null,
        email: null,
        startedAt: new Date().toISOString(),
        completedAt: null,
      };

      timer = setTimeout(() => {
        if (oauthStateSnapshot.status === 'pending') {
          const msg = `浏览器 Google OAuth 登录超时（超过 ${Math.round(timeoutMs / 1000)} 秒未完成授权），请重试。`;
          oauthStateSnapshot = {
            ...oauthStateSnapshot,
            status: 'error',
            error: msg,
          };
          cleanup();
          rejectCompletion(new ColabApiError(msg, { code: 'OAUTH_TIMEOUT' }));
        }
      }, timeoutMs);

      activeOAuthFlow = {
        completionPromise,
        browserOpened,
        redirectUri,
        codeVerifier,
        state,
        exchangeCode,
      };

      resolveStart({
        status: 'pending',
        authUrl,
        redirectUri,
        browserOpened,
      });
    });
  });

  if (!waitForCompletion) {
    // 防止未等待时 unhandledRejection
    completionPromise.catch(() => {});
    return flowInfo;
  }

  return completionPromise;
}

export async function completeBrowserOAuthManual(codeOrUrl) {
  const raw = String(codeOrUrl || '').trim();
  if (!raw) {
    throw new ColabApiError('请提供跳转后的完整回调 URL 或授权码 (code)', {
      code: 'INVALID_ARGUMENT',
    });
  }
  if (!activeOAuthFlow || typeof activeOAuthFlow.exchangeCode !== 'function') {
    throw new ColabApiError('当前没有进行中的 OAuth 授权会话，请先点击「1. 发起 Google 授权」', {
      code: 'NO_ACTIVE_OAUTH_FLOW',
    });
  }

  let code = raw;
  if (/^https?:\/\//i.test(raw) || raw.includes('code=')) {
    try {
      const parsed = new URL(raw.startsWith('http') ? raw : `http://127.0.0.1/?${raw.replace(/^\?/, '')}`);
      const extracted = parsed.searchParams.get('code');
      if (extracted) {
        code = extracted;
      }
    } catch {
      // 保留原始输入尝试作为 code
    }
  }

  return activeOAuthFlow.exchangeCode(code, activeOAuthFlow.redirectUri);
}

export async function getValidAccessToken({ interactive = true, forceReauth = false } = {}) {
  if (!forceReauth) {
    const creds = await loadCredentials();
    const expiresMs = creds.expiresAt ? Date.parse(creds.expiresAt) : NaN;
    const isNearExpiry = Number.isFinite(expiresMs) ? expiresMs - Date.now() <= 60_000 : false;

    if (creds.accessToken && !isNearExpiry) {
      return creds.accessToken;
    }

    if (creds.refreshToken) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        return refreshed;
      }
    }

    if (creds.accessToken && !Number.isFinite(expiresMs)) {
      return creds.accessToken;
    }
  }

  if (!interactive) {
    throw new ColabApiError('尚未登录 Google Colab 账号。', { code: 'NOT_AUTHENTICATED' });
  }

  const loginRes = await startBrowserOAuthLogin({
    autoOpen: true,
    waitForCompletion: true,
  });
  return loginRes.accessToken;
}

export async function ensureAuthenticated() {
  return getValidAccessToken({ interactive: true, forceReauth: false });
}

async function colabFetch(url, { method = 'GET', headers = {}, body, interactive = true } = {}) {
  let token = await getValidAccessToken({ interactive });

  const executeOnce = async (bearer) => {
    const finalUrl = new URL(url);
    if (finalUrl.hostname === new URL(COLAB_DOMAIN).hostname && !finalUrl.searchParams.has('authuser')) {
      finalUrl.searchParams.set('authuser', '0');
    }

    const reqHeaders = {
      Accept: 'application/json',
      'X-Colab-Client-Agent': 'colab-cli',
      Authorization: `Bearer ${bearer}`,
      ...headers,
    };

    return fetch(finalUrl.toString(), {
      method,
      headers: reqHeaders,
      body,
    });
  };

  let res = await executeOnce(token);

  if (res.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      token = refreshed;
      res = await executeOnce(token);
    } else if (interactive) {
      token = await getValidAccessToken({ interactive: true, forceReauth: true });
      res = await executeOnce(token);
    }
  }

  return res;
}

export async function getCcuInfo({ interactive = true } = {}) {
  const res = await colabFetch(COLAB_CCU_URL, { method: 'GET', interactive });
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

export async function getUserInfo({ interactive = true } = {}) {
  const url = `${COLAB_GAPI_DOMAIN}/v1/user-info?get_ccu_consumption_info=true`;
  const res = await colabFetch(url, { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw new ColabApiError(
      `查询 Colab 订阅与规格失败 (HTTP ${res.status}): ${rawText.slice(0, 400)}`,
      { code: `HTTP_${res.status}`, status: res.status, details: rawText.slice(0, 400) },
    );
  }

  const data = JSON.parse(stripXssiPrefix(rawText));
  const rawTier = String(data.subscriptionTier || 'SUBSCRIPTION_TIER_NONE');
  const tierLabel = rawTier
    .replace('SUBSCRIPTION_TIER_', '')
    .replace('PRO_PLUS', 'Pro+')
    .replace('PRO', 'Pro')
    .replace('NONE', 'Free')
    .replace('UNSPECIFIED', 'Free');

  return {
    subscriptionTier: tierLabel,
    rawSubscriptionTier: rawTier,
    paidComputeUnitsBalance: Number(data.paidComputeUnitsBalance ?? 0),
    consumptionRateHourly: Number(data.consumptionRateHourly ?? 0),
    assignmentsCount: Number(data.assignmentsCount ?? 0),
    eligibleAccelerators: Array.isArray(data.eligibleAccelerators) ? data.eligibleAccelerators : [],
    ineligibleAccelerators: Array.isArray(data.ineligibleAccelerators) ? data.ineligibleAccelerators : [],
    freeCcuQuotaInfo: data.freeCcuQuotaInfo || null,
    raw: data,
  };
}

export async function listAssignments({ interactive = true } = {}) {
  const url = `${COLAB_DOMAIN}${TUN_ENDPOINT}/assignments`;
  const res = await colabFetch(url, { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw new ColabApiError(
      `查询活跃运行时失败 (HTTP ${res.status}): ${rawText.slice(0, 400)}`,
      { code: `HTTP_${res.status}`, status: res.status, details: rawText.slice(0, 400) },
    );
  }

  const parsed = JSON.parse(stripXssiPrefix(rawText));
  const list = Array.isArray(parsed?.assignments) ? parsed.assignments : [];
  return list.map((item) => ({
    endpoint: String(item.endpoint || ''),
    accelerator: String(item.accelerator || 'NONE').toUpperCase(),
    variant: item.variant,
    machineShape: item.machineShape,
    runtimeProxyInfo: item.runtimeProxyInfo
      ? {
          url: String(item.runtimeProxyInfo.url || '').replace(/\/+$/, ''),
          token: String(item.runtimeProxyInfo.token || ''),
          tokenExpiresInSeconds: Number(item.runtimeProxyInfo.tokenExpiresInSeconds || 0),
        }
      : null,
  }));
}

function mapAssignParams(accelerator = 'L4', highMem = false) {
  const norm = String(accelerator || 'L4').toUpperCase();
  const params = new URLSearchParams();
  params.set('nbh', uuidToWebSafeBase64());
  params.set('authuser', '0');

  if (norm === 'CPU' || norm === 'NONE') {
    params.set('variant', 'DEFAULT');
  } else if (norm === 'TPU_V5E1' || norm === 'V5E1') {
    params.set('variant', 'TPU');
    params.set('accelerator', 'V5E1');
  } else if (norm === 'TPU_V6E1' || norm === 'V6E1') {
    params.set('variant', 'TPU');
    params.set('accelerator', 'V6E1');
  } else {
    params.set('variant', 'GPU');
    params.set('accelerator', norm);
  }

  const highMemOnly = new Set(['L4', 'V5E1', 'V6E1', 'TPU_V5E1', 'TPU_V6E1']);
  if (highMem && !highMemOnly.has(norm)) {
    params.set('shape', 'hm');
  }
  return params;
}

export async function assignRuntime({ accelerator = 'L4', highMem = false } = {}) {
  const params = mapAssignParams(accelerator, highMem);
  const assignUrl = `${COLAB_DOMAIN}${TUN_ENDPOINT}/assign?${params.toString()}`;

  const getOnce = async () => {
    const res = await colabFetch(assignUrl, { method: 'GET' });
    const rawText = await res.text();
    if (!res.ok) {
      throw new ColabApiError(
        `获取 Colab 分配令牌失败 (HTTP ${res.status}): ${rawText.slice(0, 400)}`,
        { code: `HTTP_${res.status}`, status: res.status, details: rawText.slice(0, 400) },
      );
    }
    return JSON.parse(stripXssiPrefix(rawText));
  };

  let step1 = await getOnce();
  if (step1.endpoint && step1.runtimeProxyInfo) {
    return {
      endpoint: step1.endpoint,
      accelerator: String(step1.accelerator || accelerator).toUpperCase(),
      variant: step1.variant,
      runtimeProxyInfo: {
        url: String(step1.runtimeProxyInfo.url || '').replace(/\/+$/, ''),
        token: String(step1.runtimeProxyInfo.token || ''),
        tokenExpiresInSeconds: Number(step1.runtimeProxyInfo.tokenExpiresInSeconds || 0),
      },
      reusedByAssign: true,
    };
  }

  const retries = 2;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const xsrfToken = step1.token;
    if (!xsrfToken) {
      throw new ColabApiError('Colab /tun/m/assign 未返回 XSRF token', {
        code: 'MISSING_XSRF_TOKEN',
        details: step1,
      });
    }

    const postRes = await colabFetch(assignUrl, {
      method: 'POST',
      headers: {
        'X-Goog-Colab-Token': xsrfToken,
      },
    });
    const postText = await postRes.text();

    if (postRes.ok) {
      const assigned = JSON.parse(stripXssiPrefix(postText));
      return {
        endpoint: String(assigned.endpoint || ''),
        accelerator: String(assigned.accelerator || accelerator).toUpperCase(),
        variant: assigned.variant,
        runtimeProxyInfo: assigned.runtimeProxyInfo
          ? {
              url: String(assigned.runtimeProxyInfo.url || '').replace(/\/+$/, ''),
              token: String(assigned.runtimeProxyInfo.token || ''),
              tokenExpiresInSeconds: Number(assigned.runtimeProxyInfo.tokenExpiresInSeconds || 0),
            }
          : null,
        reusedByAssign: false,
      };
    }

    if (postRes.status === 412) {
      throw new ColabApiError(
        '已达到当前账号同时运行实例数上限 (HTTP 412)，请先释放已有运行时后再试。',
        { code: 'TOO_MANY_ASSIGNMENTS', status: 412, details: postText.slice(0, 400) },
      );
    }

    const retryable = [502, 503, 504].includes(postRes.status);
    if (!retryable || attempt >= retries) {
      throw new ColabApiError(
        `分配 Colab 运行时失败 (HTTP ${postRes.status}): ${postText.slice(0, 400)}`,
        { code: `HTTP_${postRes.status}`, status: postRes.status, details: postText.slice(0, 400) },
      );
    }

    await new Promise((r) => setTimeout(r, 3000 * 2 ** attempt));
    step1 = await getOnce();
    if (step1.endpoint && step1.runtimeProxyInfo) {
      return {
        endpoint: step1.endpoint,
        accelerator: String(step1.accelerator || accelerator).toUpperCase(),
        variant: step1.variant,
        runtimeProxyInfo: {
          url: String(step1.runtimeProxyInfo.url || '').replace(/\/+$/, ''),
          token: String(step1.runtimeProxyInfo.token || ''),
          tokenExpiresInSeconds: Number(step1.runtimeProxyInfo.tokenExpiresInSeconds || 0),
        },
        reusedByAssign: true,
      };
    }
  }
}

export async function unassignRuntime(endpoint) {
  if (!endpoint) {
    throw new ColabApiError('endpoint 不能为空', { code: 'INVALID_ARGUMENT' });
  }
  const url = `${COLAB_DOMAIN}${TUN_ENDPOINT}/unassign/${encodeURIComponent(endpoint)}`;
  const getRes = await colabFetch(url, { method: 'GET' });
  const getText = await getRes.text();
  if (!getRes.ok) {
    throw new ColabApiError(
      `获取销毁令牌失败 (HTTP ${getRes.status}): ${getText.slice(0, 400)}`,
      { code: `HTTP_${getRes.status}`, status: getRes.status },
    );
  }
  const data = JSON.parse(stripXssiPrefix(getText));
  if (!data?.token) {
    throw new ColabApiError('Colab /tun/m/unassign 未返回 XSRF token', {
      code: 'MISSING_XSRF_TOKEN',
    });
  }

  const postRes = await colabFetch(url, {
    method: 'POST',
    headers: {
      'X-Goog-Colab-Token': data.token,
    },
  });
  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new ColabApiError(
      `销毁运行时 ${endpoint} 失败 (HTTP ${postRes.status}): ${errText.slice(0, 400)}`,
      { code: `HTTP_${postRes.status}`, status: postRes.status },
    );
  }
  return { endpoint, unassigned: true };
}

export async function resolveRuntimeConnection(runtime) {
  const assignments = await listAssignments();
  if (assignments.length === 0) {
    throw new ColabApiError('当前没有活跃的 Colab 运行时，请先创建或使用 colab_auto_run。', {
      code: 'NO_ACTIVE_RUNTIME',
    });
  }

  const target = runtime ? assignments.find((a) => a.endpoint === runtime) : assignments[0];
  if (!target) {
    throw new ColabApiError(`未找到活跃运行时 "${runtime}"`, {
      code: 'RUNTIME_NOT_FOUND',
    });
  }
  if (!target.runtimeProxyInfo?.url || !target.runtimeProxyInfo?.token) {
    throw new ColabApiError(`运行时 "${target.endpoint}" 缺少 runtimeProxyInfo 连接信息`, {
      code: 'MISSING_CONNECTION_INFO',
    });
  }
  return {
    endpoint: target.endpoint,
    accelerator: target.accelerator,
    url: target.runtimeProxyInfo.url,
    token: target.runtimeProxyInfo.token,
  };
}

function buildProxyUrl(baseUrl, subPath, token, extraParams = {}) {
  const cleanBase = String(baseUrl).replace(/\/+$/, '');
  const cleanSub = String(subPath).replace(/^\/+/, '');
  const u = new URL(`${cleanBase}/${cleanSub}`);
  u.searchParams.set('authuser', '0');
  u.searchParams.set('colab-runtime-proxy-token', token);
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null) {
      u.searchParams.set(k, String(v));
    }
  }
  return u.toString();
}

async function ensureKernel(proxyUrl, proxyToken, preferredKernelId) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Colab-Client-Agent': 'colab-cli',
    'X-Colab-Runtime-Proxy-Token': proxyToken,
  };

  if (preferredKernelId) {
    return preferredKernelId;
  }

  const listUrl = buildProxyUrl(proxyUrl, 'api/kernels', proxyToken);
  const listRes = await fetch(listUrl, { method: 'GET', headers });
  if (listRes.ok) {
    const kernels = await listRes.json().catch(() => []);
    if (Array.isArray(kernels) && kernels.length > 0 && kernels[0]?.id) {
      return String(kernels[0].id);
    }
  }

  const createRes = await fetch(listUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'python3' }),
  });
  const createText = await createRes.text();
  if (!createRes.ok) {
    throw new ColabApiError(
      `创建远端 Python Kernel 失败 (HTTP ${createRes.status}): ${createText.slice(0, 400)}`,
      { code: `HTTP_${createRes.status}`, status: createRes.status },
    );
  }
  const created = JSON.parse(createText);
  if (!created?.id) {
    throw new ColabApiError('创建 Kernel 成功但未返回 kernel id', { code: 'MISSING_KERNEL_ID' });
  }
  return String(created.id);
}

function stripAnsi(str) {
  return String(str || '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
}

export async function executeCodeOnRuntime({
  runtime,
  code,
  session,
  timeoutMs = 120_000,
} = {}) {
  const conn = await resolveRuntimeConnection(runtime);
  const kernelId = await ensureKernel(conn.url, conn.token, session);
  const wsSessionId = crypto.randomUUID().replace(/-/g, '');

  const httpUrl = new URL(conn.url);
  const wsProto = httpUrl.protocol === 'http:' ? 'ws:' : 'wss:';
  const basePath = httpUrl.pathname.replace(/\/+$/, '');
  const wsUrl = new URL(`${wsProto}//${httpUrl.host}${basePath}/api/kernels/${encodeURIComponent(kernelId)}/channels`);
  wsUrl.searchParams.set('session_id', wsSessionId);
  wsUrl.searchParams.set('colab-runtime-proxy-token', conn.token);

  const msgId = crypto.randomUUID().replace(/-/g, '');
  const executeMsg = {
    header: {
      msg_id: msgId,
      username: 'colab-control',
      session: wsSessionId,
      date: new Date().toISOString(),
      msg_type: 'execute_request',
      version: '5.3',
    },
    parent_header: {},
    metadata: {},
    content: {
      code,
      silent: false,
      store_history: true,
      user_expressions: {},
      allow_stdin: false,
      stop_on_error: true,
    },
    buffers: [],
    channel: 'shell',
  };

  return new Promise((resolve, reject) => {
    const stdoutChunks = [];
    const stderrChunks = [];
    const results = [];
    const errors = [];
    let executionCount = null;
    let status = 'ok';
    let gotIdle = false;
    let gotReply = false;
    let idleGraceTimer = null;
    let settled = false;

    const ws = new WebSocket(wsUrl.toString());

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      if (idleGraceTimer) clearTimeout(idleGraceTimer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (err) {
        reject(err);
      } else {
        resolve({
          runtime: conn.endpoint,
          accelerator: conn.accelerator,
          session: kernelId,
          status,
          executionCount,
          stdout: stdoutChunks.join(''),
          stderr: stderrChunks.join(''),
          results,
          errors,
        });
      }
    };

    const overallTimer = setTimeout(() => {
      finish(
        new ColabApiError(
          `远程代码执行超时（超过 ${Math.round(timeoutMs / 1000)} 秒），可传入 session: "${kernelId}" 分段续跑。`,
          { code: 'EXEC_TIMEOUT' },
        ),
      );
    }, timeoutMs);

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify(executeMsg));
    });

    ws.addEventListener('error', () => {
      finish(
        new ColabApiError('连接 Colab Kernel WebSocket 失败', {
          code: 'WS_ERROR',
        }),
      );
    });

    ws.addEventListener('close', (ev) => {
      if (!settled) {
        if (gotIdle || gotReply) {
          finish(null);
        } else {
          finish(
            new ColabApiError(`Kernel WebSocket 意外关闭 (code=${ev.code})`, {
              code: 'WS_CLOSED',
            }),
          );
        }
      }
    });

    ws.addEventListener('message', async (ev) => {
      try {
        const raw = typeof ev.data === 'string' ? ev.data : await ev.data.text();
        const msg = JSON.parse(raw);
        const msgType = msg?.header?.msg_type || msg?.msg_type;
        const parentId = msg?.parent_header?.msg_id;
        const content = msg?.content || {};

        if (msgType === 'status' && ['dead', 'restarting'].includes(content.execution_state)) {
          finish(
            new ColabApiError(`远端 Kernel 在执行完成前变为 ${content.execution_state}`, {
              code: 'KERNEL_GONE',
            }),
          );
          return;
        }

        if (parentId !== msgId) return;

        if (msgType === 'stream') {
          if (content.name === 'stderr') stderrChunks.push(content.text || '');
          else stdoutChunks.push(content.text || '');
        } else if (msgType === 'execute_result' || msgType === 'display_data') {
          if (content.data?.['text/plain']) {
            results.push(String(content.data['text/plain']));
          }
        } else if (msgType === 'error') {
          status = 'error';
          const tb = Array.isArray(content.traceback) ? content.traceback.map(stripAnsi).join('\n') : '';
          errors.push({
            ename: content.ename || 'Error',
            evalue: content.evalue || '',
            traceback: tb,
          });
        } else if (msgType === 'execute_reply') {
          gotReply = true;
          if (content.status) status = content.status;
          if (content.execution_count !== undefined) executionCount = content.execution_count;
          if (gotIdle) finish(null);
        } else if (msgType === 'status' && content.execution_state === 'idle') {
          gotIdle = true;
          if (gotReply) {
            finish(null);
          } else {
            idleGraceTimer = setTimeout(() => finish(null), 500);
          }
        }
      } catch {
        // 忽略非 JSON 二进制帧
      }
    });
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
  const conn = await resolveRuntimeConnection(runtime);
  const encodedPath = encodeRemotePath(remotePath);
  const endpoint = buildProxyUrl(conn.url, `api/contents/${encodedPath}`, conn.token);

  const buffer = await fs.readFile(localPath);
  const totalBytes = buffer.byteLength;
  const headers = {
    'Content-Type': 'application/json',
    'X-Colab-Client-Agent': 'colab-cli',
    'X-Colab-Runtime-Proxy-Token': conn.token,
  };

  if (totalBytes <= CHUNK_THRESHOLD_BYTES) {
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers,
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
      runtime: conn.endpoint,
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
    const chunkIndex = i === totalChunks - 1 ? -1 : i + 1;

    const res = await fetch(endpoint, {
      method: 'PUT',
      headers,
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
    runtime: conn.endpoint,
    localPath,
    remotePath,
    bytes: totalBytes,
    chunked: true,
    chunks: totalChunks,
  };
}

export async function downloadFile({ runtime, remotePath, localPath }) {
  const conn = await resolveRuntimeConnection(runtime);
  const encodedPath = encodeRemotePath(remotePath);
  const filesUrl = buildProxyUrl(conn.url, `files/${encodedPath}`, conn.token);

  const headers = {
    'X-Colab-Client-Agent': 'colab-cli',
    'X-Colab-Runtime-Proxy-Token': conn.token,
  };

  let data;
  const res = await fetch(filesUrl, { method: 'GET', headers });
  if (res.ok) {
    data = Buffer.from(await res.arrayBuffer());
  } else if (res.status === 404) {
    const contentsUrl = buildProxyUrl(conn.url, `api/contents/${encodedPath}`, conn.token, {
      content: '1',
    });
    const cRes = await fetch(contentsUrl, { method: 'GET', headers });
    if (!cRes.ok) {
      const errText = await cRes.text();
      throw new ColabApiError(`下载文件失败 (HTTP ${cRes.status}): ${errText.slice(0, 400)}`, {
        code: `HTTP_${cRes.status}`,
        status: cRes.status,
      });
    }
    const payload = await cRes.json();
    if (payload.format === 'base64') {
      data = Buffer.from(String(payload.content || ''), 'base64');
    } else if (payload.format === 'json') {
      data = Buffer.from(JSON.stringify(payload.content, null, 2), 'utf8');
    } else {
      data = Buffer.from(String(payload.content || ''), 'utf8');
    }
  } else {
    const errText = await res.text();
    throw new ColabApiError(`下载文件失败 (HTTP ${res.status}): ${errText.slice(0, 400)}`, {
      code: `HTTP_${res.status}`,
      status: res.status,
    });
  }

  await fs.mkdir(path.dirname(path.resolve(localPath)), { recursive: true });
  await fs.writeFile(localPath, data);

  return {
    direction: 'download',
    runtime: conn.endpoint,
    localPath,
    remotePath,
    bytes: data.byteLength,
  };
}
