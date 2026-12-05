import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

// Official Google Colab REST API & OAuth 2.0 endpoints
export const COLAB_API_BASE = 'https://colaboratory.googleapis.com';
export const OAUTH_AUTH_URI = 'https://accounts.google.com/o/oauth2/v2/auth';
export const OAUTH_TOKEN_URI = 'https://oauth2.googleapis.com/token';
export const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';

export const COLAB_SCOPE = 'https://www.googleapis.com/auth/colaboratory';
export const COLAB_READONLY_SCOPE = 'https://www.googleapis.com/auth/colaboratory.readonly';
export const DEFAULT_OAUTH_SCOPES = [
  COLAB_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
  'openid',
];

export const CHUNK_THRESHOLD_BYTES = 30 * 1024 * 1024; // 30MB
export const CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16MB
export const DEFAULT_OAUTH_TIMEOUT_MS = 180_000;
export const CLIENT_USER_AGENT = 'colab-control/3.0.0';

const MAX_RETRIES = 3;
const OPERATION_POLL_TIMEOUT_MS = 180_000;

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

export function getOAuthConfigPath() {
  return path.join(getPluginDataDir(), 'oauth-config.json');
}

export function getColabCliTokenPath() {
  const override = sanitizeString(process.env.COLAB_CLI_TOKEN_PATH);
  if (override) return override;
  return path.join(os.homedir(), '.config', 'colab-cli', 'token.json');
}

export function maskToken(token) {
  if (!token) return '(未配置)';
  if (token.length <= 12) return `${token.slice(0, 3)}***`;
  return `${token.slice(0, 6)}...${token.slice(-4)} (len=${token.length})`;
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

async function readJsonFileSafe(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadOAuthConfig() {
  const configPath = getOAuthConfigPath();
  const fileData = (await readJsonFileSafe(configPath)) || {};

  const clientId =
    sanitizeString(process.env.COLAB_OAUTH_CLIENT_ID) ||
    sanitizeString(fileData.client_id || fileData.clientId);
  const clientSecret =
    sanitizeString(process.env.COLAB_OAUTH_CLIENT_SECRET) ||
    sanitizeString(fileData.client_secret || fileData.clientSecret);
  const quotaProject =
    sanitizeString(process.env.COLAB_QUOTA_PROJECT) ||
    sanitizeString(process.env.GOOGLE_CLOUD_QUOTA_PROJECT) ||
    sanitizeString(fileData.quota_project || fileData.quotaProject);

  return {
    clientId,
    clientSecret,
    quotaProject,
    configured: Boolean(clientId && clientSecret),
    configPath,
    source: sanitizeString(process.env.COLAB_OAUTH_CLIENT_ID)
      ? 'env'
      : fileData.client_id || fileData.clientId
        ? 'file'
        : 'none',
  };
}

export async function saveOAuthConfig({ client_id, client_secret, quota_project } = {}) {
  const configPath = getOAuthConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });

  const existing = (await readJsonFileSafe(configPath)) || {};
  const next = { ...existing };

  if (typeof client_id === 'string' && client_id.trim()) {
    next.client_id = client_id.trim();
  }
  if (typeof client_secret === 'string' && client_secret.trim()) {
    next.client_secret = client_secret.trim();
  }
  if (typeof quota_project === 'string') {
    if (quota_project.trim()) {
      next.quota_project = quota_project.trim();
    } else {
      delete next.quota_project;
    }
  }
  next.updated_at = new Date().toISOString();

  await fs.writeFile(configPath, `${JSON.stringify(next, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });

  return loadOAuthConfig();
}

async function loadColabCliCredentials() {
  const cliPath = getColabCliTokenPath();
  const parsed = await readJsonFileSafe(cliPath);
  if (!parsed) return null;

  const scopes = Array.isArray(parsed.scopes)
    ? parsed.scopes
    : typeof parsed.scope === 'string'
      ? parsed.scope.split(/\s+/).filter(Boolean)
      : [];

  const hasColabScope =
    scopes.length === 0 ||
    scopes.includes(COLAB_SCOPE) ||
    scopes.includes(COLAB_READONLY_SCOPE);
  if (!hasColabScope) return null;

  const accessToken = sanitizeString(parsed.token || parsed.access_token);
  const refreshToken = sanitizeString(parsed.refresh_token);
  const clientId = sanitizeString(parsed.client_id);
  const clientSecret = sanitizeString(parsed.client_secret);
  const quotaProject = sanitizeString(parsed.quota_project_id || parsed.quota_project);
  const expiresAt = typeof parsed.expiry === 'string' ? parsed.expiry : '';

  if (!accessToken && !refreshToken) return null;

  return {
    source: 'colab-cli',
    accessToken,
    refreshToken,
    clientId,
    clientSecret,
    tokenUri: sanitizeString(parsed.token_uri) || OAUTH_TOKEN_URI,
    quotaProject,
    expiresAt,
    scope: scopes.join(' '),
    email: sanitizeString(parsed.email),
    updatedAt: '',
    authPath: cliPath,
    fileExists: true,
  };
}

// In-memory cache for refreshed colab-cli access tokens (never overwrites ~/.config/colab-cli/token.json)
let inMemoryCliToken = {
  accessToken: '',
  expiresAt: '',
  email: '',
};

export async function loadCredentials() {
  const authPath = getAuthFilePath();
  const fileData = await readJsonFileSafe(authPath);

  if (fileData && (sanitizeString(fileData.access_token || fileData.accessToken) || sanitizeString(fileData.refresh_token || fileData.refreshToken))) {
    return {
      source: 'plugin-oauth',
      accessToken: sanitizeString(fileData.access_token || fileData.accessToken),
      refreshToken: sanitizeString(fileData.refresh_token || fileData.refreshToken),
      expiresAt: typeof fileData.expires_at === 'string' ? fileData.expires_at : '',
      scope: typeof fileData.scope === 'string' ? fileData.scope : '',
      email: sanitizeString(fileData.email || fileData.account_email),
      updatedAt: typeof fileData.updated_at === 'string' ? fileData.updated_at : '',
      authPath,
      fileExists: true,
    };
  }

  const cliCreds = await loadColabCliCredentials();
  if (cliCreds) {
    if (inMemoryCliToken.accessToken) {
      return {
        ...cliCreds,
        accessToken: inMemoryCliToken.accessToken,
        expiresAt: inMemoryCliToken.expiresAt || cliCreds.expiresAt,
        email: inMemoryCliToken.email || cliCreds.email,
      };
    }
    return cliCreds;
  }

  return {
    source: 'none',
    accessToken: '',
    refreshToken: '',
    expiresAt: '',
    scope: '',
    email: '',
    updatedAt: '',
    authPath,
    fileExists: false,
  };
}

export async function getCredentialStatus() {
  const [creds, oauthConfig] = await Promise.all([loadCredentials(), loadOAuthConfig()]);
  const expiresMs = creds.expiresAt ? Date.parse(creds.expiresAt) : NaN;
  const isExpired = Number.isFinite(expiresMs) ? expiresMs <= Date.now() : false;
  const effectiveQuotaProject = oauthConfig.quotaProject || creds.quotaProject || '';

  return {
    authenticated: Boolean(creds.accessToken || creds.refreshToken),
    authSource: creds.source,
    hasAccessToken: Boolean(creds.accessToken),
    maskedToken: maskToken(creds.accessToken),
    hasRefreshToken: Boolean(creds.refreshToken),
    expiresAt: creds.expiresAt || null,
    isExpired,
    email: creds.email || null,
    scope: creds.scope || null,
    updatedAt: creds.updatedAt || null,
    authPath: creds.authPath,
    oauthConfigured: oauthConfig.configured,
    oauthClientIdMasked: maskToken(oauthConfig.clientId),
    oauthConfigPath: oauthConfig.configPath,
    quotaProject: effectiveQuotaProject || null,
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

  const existing = (await readJsonFileSafe(authPath)) || {};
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
  inMemoryCliToken = { accessToken: '', expiresAt: '', email: '' };
  try {
    await fs.unlink(authPath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  return { cleared: true, authPath };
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

    let clientId = '';
    let clientSecret = '';
    let tokenUri = OAUTH_TOKEN_URI;

    if (creds.source === 'colab-cli') {
      clientId = creds.clientId || '';
      clientSecret = creds.clientSecret || '';
      tokenUri = creds.tokenUri || OAUTH_TOKEN_URI;
    } else {
      const oauthConfig = await loadOAuthConfig();
      clientId = oauthConfig.clientId;
      clientSecret = oauthConfig.clientSecret;
    }

    if (!clientId) {
      return null;
    }

    const params = {
      client_id: clientId,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    };
    if (clientSecret) {
      params.client_secret = clientSecret;
    }

    const res = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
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

    if (creds.source === 'colab-cli') {
      inMemoryCliToken = {
        accessToken: data.access_token,
        expiresAt,
        email,
      };
    } else {
      await saveCredentials({
        access_token: data.access_token,
        refresh_token: data.refresh_token || creds.refreshToken,
        expires_at: expiresAt || undefined,
        scope: data.scope || creds.scope || undefined,
        email: email || undefined,
      });
    }

    return data.access_token;
  })().finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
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

  const oauthConfig = await loadOAuthConfig();
  if (!oauthConfig.configured) {
    throw new ColabApiError(
      '尚未配置自有 Google Cloud OAuth 2.0 桌面端凭据。请先在设置面板或通过 colab_configure_oauth 填入您自己 GCP 项目的 client_id、client_secret 与 quota_project（或先在终端运行官方 google-colab-cli 完成登录）。',
      { code: 'OAUTH_NOT_CONFIGURED' },
    );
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
      client_id: oauthConfig.clientId,
      client_secret: oauthConfig.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });

    const tokenRes = await fetch(OAUTH_TOKEN_URI, {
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
      scope: tokenData.scope || DEFAULT_OAUTH_SCOPES.join(' '),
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
              '<h2 style="color:#cf222e">授权未完成</h2><p>请关闭此标签页并返回客户端。</p></body></html>',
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
              '<h2 style="color:#cf222e">状态校验失败</h2><p>请返回客户端重新发起登录。</p></body></html>',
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
            '<h2 style="color:#3fb950">Colab Control 授权成功</h2>' +
            `<p>${result.email ? `账号 ${result.email} 已完成官方 Colab API 授权，` : ''}凭证已安全保存至本地数据目录。</p>` +
            '<p style="color:#8b949e">现在可以关闭此浏览器标签页并返回客户端。</p>' +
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
        rejectCompletion(
          err instanceof Error ? err : new ColabApiError(msg, { code: 'OAUTH_INTERNAL_ERROR' }),
        );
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
        client_id: oauthConfig.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: DEFAULT_OAUTH_SCOPES.join(' '),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      });
      const authUrl = `${OAUTH_AUTH_URI}?${params.toString()}`;
      const browserOpened = autoOpen ? openBrowserUrl(authUrl) : false;
      process.stderr.write(`[colab-control] OAuth URL ready (loopback port ${addr.port})\n`);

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
    throw new ColabApiError('当前没有进行中的 OAuth 授权会话，请先发起 Google 授权', {
      code: 'NO_ACTIVE_OAUTH_FLOW',
    });
  }

  let code = raw;
  if (/^https?:\/\//i.test(raw) || raw.includes('code=')) {
    try {
      const parsed = new URL(
        raw.startsWith('http') ? raw : `http://127.0.0.1/?${raw.replace(/^\?/, '')}`,
      );
      const extracted = parsed.searchParams.get('code');
      if (extracted) {
        code = extracted;
      }
    } catch {
      // keep raw input as code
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
    throw new ColabApiError('尚未完成 Google Colab API 授权。', { code: 'NOT_AUTHENTICATED' });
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

async function resolveQuotaProject() {
  const [oauthConfig, creds] = await Promise.all([loadOAuthConfig(), loadCredentials()]);
  return oauthConfig.quotaProject || creds.quotaProject || '';
}

async function colabApiFetch(
  apiPath,
  { method = 'GET', headers = {}, body, interactive = true } = {},
) {
  let token = await getValidAccessToken({ interactive });
  const quotaProject = await resolveQuotaProject();
  const url = apiPath.startsWith('http') ? apiPath : `${COLAB_API_BASE}${apiPath}`;

  const executeOnce = async (bearer) => {
    const reqHeaders = {
      Accept: 'application/json',
      'User-Agent': CLIENT_USER_AGENT,
      Authorization: `Bearer ${bearer}`,
      ...headers,
    };
    if (quotaProject && !reqHeaders['x-goog-user-project']) {
      reqHeaders['x-goog-user-project'] = quotaProject;
    }
    if (body !== undefined && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    return fetch(url, {
      method,
      headers: reqHeaders,
      body: body !== undefined && typeof body !== 'string' ? JSON.stringify(body) : body,
    });
  };

  let attempt = 0;
  while (true) {
    let res = await executeOnce(token);

    if (res.status === 401 && attempt === 0) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        token = refreshed;
        res = await executeOnce(token);
      } else if (interactive) {
        const oauthConfig = await loadOAuthConfig();
        if (oauthConfig.configured) {
          token = await getValidAccessToken({ interactive: true, forceReauth: true });
          res = await executeOnce(token);
        }
      }
    }

    if ((res.status === 429 || res.status === 503) && attempt < MAX_RETRIES) {
      attempt += 1;
      const delayMs = 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 400);
      await sleep(delayMs);
      continue;
    }

    return res;
  }
}

function parseGoogleApiError(rawText, status, fallbackMsg) {
  try {
    const parsed = JSON.parse(rawText);
    const errObj = parsed?.error || parsed;
    const message = errObj?.message || fallbackMsg;
    const apiStatus = errObj?.status || `HTTP_${status}`;
    return new ColabApiError(`${fallbackMsg} (${apiStatus}): ${message}`, {
      code: apiStatus,
      status,
      details: errObj,
    });
  } catch {
    return new ColabApiError(`${fallbackMsg} (HTTP ${status}): ${rawText.slice(0, 400)}`, {
      code: `HTTP_${status}`,
      status,
      details: rawText.slice(0, 400),
    });
  }
}

export function normalizeRuntimeName(runtime) {
  const cleaned = String(runtime || '').trim().replace(/^\/+/, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('runtimes/')) return cleaned;
  return `runtimes/${cleaned}`;
}

export function extractRuntimeId(runtimeName) {
  return String(runtimeName || '').replace(/^runtimes\//, '');
}

function normalizeTierLabel(rawTier) {
  const tier = String(rawTier || 'SUBSCRIPTION_TIER_UNSPECIFIED');
  if (tier === 'SUBSCRIPTION_TIER_PRO_PLUS') return 'Pro+';
  if (tier === 'SUBSCRIPTION_TIER_PRO') return 'Pro';
  if (tier === 'SUBSCRIPTION_TIER_FREE') return 'Free';
  return 'Unknown';
}

function formatAcceleratorLabel(specKey) {
  if (!specKey || typeof specKey !== 'object') return 'CPU';
  const variant = String(specKey.variant || '').toUpperCase();
  const accelerator = String(specKey.accelerator || '').toUpperCase();
  if (!accelerator || accelerator === 'NONE' || accelerator === 'ACCELERATOR_UNSPECIFIED') {
    return variant === 'TPU' ? 'TPU' : 'CPU';
  }
  if (variant === 'TPU' && !accelerator.startsWith('TPU_')) {
    return `TPU_${accelerator}`;
  }
  return accelerator;
}

function normalizeRuntimeObject(item) {
  const name = String(item?.name || '');
  const specKey = item?.runtimeSpec || item?.runtime_spec || {};
  const conn = item?.connectionInfo || item?.connection_info || null;
  return {
    name,
    runtimeId: extractRuntimeId(name),
    endpoint: name,
    accelerator: formatAcceleratorLabel(specKey),
    variant: String(specKey.variant || 'VARIANT_DEFAULT'),
    shape: String(specKey.shape || 'SHAPE_STANDARD'),
    runtimeSpec: specKey,
    version: item?.version || null,
    state: String(item?.state || 'RUNNING'),
    connectionInfo: conn
      ? {
          url: String(conn.url || '').replace(/\/+$/, ''),
          token: String(conn.token || ''),
          expireTime: conn.expireTime || conn.expire_time || null,
        }
      : null,
  };
}

export async function getSubscription({ interactive = true } = {}) {
  const res = await colabApiFetch('/v1beta/subscription', { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, '查询 Colab 订阅信息失败');
  }
  const data = JSON.parse(rawText);
  const rawTier = String(data.tier || 'SUBSCRIPTION_TIER_UNSPECIFIED');
  return {
    name: data.name || 'subscription',
    tier: rawTier,
    subscriptionTier: normalizeTierLabel(rawTier),
    raw: data,
  };
}

export async function listRuntimeSpecs({ interactive = true } = {}) {
  const res = await colabApiFetch('/v1beta/runtimespecs', { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, '查询可用运行时规格失败');
  }
  const data = JSON.parse(rawText);
  const specs = Array.isArray(data.runtimeSpecs) ? data.runtimeSpecs : [];
  return specs.map((spec) => {
    const key = spec?.key || {};
    return {
      key,
      eligible: Boolean(spec?.eligible),
      accelerator: formatAcceleratorLabel(key),
      variant: String(key.variant || ''),
      shape: String(key.shape || ''),
    };
  });
}

export async function listRuntimes({ interactive = true } = {}) {
  const res = await colabApiFetch('/v1beta/runtimes', { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, '查询活跃运行时列表失败');
  }
  const data = JSON.parse(rawText);
  const list = Array.isArray(data.runtimes) ? data.runtimes : [];
  return list.map(normalizeRuntimeObject);
}

export async function getRuntime(runtimeName, { interactive = true } = {}) {
  const normalized = normalizeRuntimeName(runtimeName);
  if (!normalized) {
    throw new ColabApiError('runtime 名称不能为空', { code: 'INVALID_ARGUMENT' });
  }
  const res = await colabApiFetch(`/v1beta/${normalized}`, { method: 'GET', interactive });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, `查询运行时 ${normalized} 失败`);
  }
  return normalizeRuntimeObject(JSON.parse(rawText));
}

function matchSpecToRequest(spec, targetAccelerator, highMem) {
  const want = String(targetAccelerator || 'L4').toUpperCase();
  const accel = spec.accelerator.toUpperCase();
  const rawAccel = String(spec.key?.accelerator || '').toUpperCase();
  const variant = String(spec.key?.variant || '').toUpperCase();
  const shape = String(spec.key?.shape || '').toUpperCase();

  let accelMatched = false;
  if (want === 'CPU') {
    accelMatched = accel === 'CPU' || (!rawAccel && variant !== 'GPU' && variant !== 'TPU');
  } else if (want === 'TPU_V5E1' || want === 'V5E1') {
    accelMatched = accel === 'TPU_V5E1' || rawAccel === 'V5E1' || rawAccel.includes('V5E1');
  } else if (want === 'TPU_V6E1' || want === 'V6E1') {
    accelMatched = accel === 'TPU_V6E1' || rawAccel === 'V6E1' || rawAccel.includes('V6E1');
  } else {
    accelMatched = accel === want || rawAccel === want || accel.includes(want);
  }
  if (!accelMatched) return false;

  if (highMem) {
    return shape.includes('HIGHMEM') || shape.includes('HIGH_MEM');
  }
  return !shape || shape.includes('STANDARD') || shape.includes('DEFAULT');
}

async function waitForOperation(operation, { interactive = true } = {}) {
  if (operation?.done) {
    if (operation.error) {
      throw new ColabApiError(operation.error.message || '创建运行时操作失败', {
        code: String(operation.error.code || 'OPERATION_ERROR'),
        details: operation.error,
      });
    }
    return operation.response || null;
  }

  const opName = String(operation?.name || '').replace(/^\/+/, '');
  if (!opName) {
    return operation?.response || operation;
  }

  const deadline = Date.now() + OPERATION_POLL_TIMEOUT_MS;
  let pollInterval = 1200;

  while (Date.now() < deadline) {
    await sleep(pollInterval);
    const opPath = opName.startsWith('v1/') ? `/${opName}` : `/v1/${opName}`;
    const res = await colabApiFetch(opPath, { method: 'GET', interactive });
    const rawText = await res.text();
    if (!res.ok) {
      throw parseGoogleApiError(rawText, res.status, `轮询运行时创建操作 ${opName} 失败`);
    }
    const current = JSON.parse(rawText);
    if (current.done) {
      if (current.error) {
        throw new ColabApiError(current.error.message || '创建运行时操作失败', {
          code: String(current.error.code || 'OPERATION_ERROR'),
          details: current.error,
        });
      }
      return current.response || null;
    }
    pollInterval = Math.min(3500, Math.round(pollInterval * 1.3));
  }

  throw new ColabApiError('等待 Colab 运行时创建就绪超时，请稍后调用 list_runtimes 检查。', {
    code: 'DEADLINE_EXCEEDED',
  });
}

export async function createRuntime({
  accelerator = 'L4',
  highMem = false,
  version = '',
  interactive = true,
} = {}) {
  const specs = await listRuntimeSpecs({ interactive });
  const eligibleSpecs = specs.filter((s) => s.eligible);

  let chosen = eligibleSpecs.find((s) => matchSpecToRequest(s, accelerator, highMem));
  if (!chosen && !highMem) {
    // Allow any eligible shape for that accelerator if STANDARD wasn't explicitly named
    chosen = eligibleSpecs.find((s) => {
      const want = String(accelerator || 'L4').toUpperCase();
      return s.accelerator.toUpperCase() === want || s.accelerator.toUpperCase().includes(want);
    });
  }

  if (!chosen) {
    const availableList = [...new Set(eligibleSpecs.map((s) => s.accelerator))].join(', ') || '无';
    throw new ColabApiError(
      `当前账号不支持申请 ${accelerator}${highMem ? ' (High-Mem)' : ''} 规格。当前有资格申请的规格: ${availableList}`,
      { code: 'SPEC_INELIGIBLE', details: { eligibleSpecs } },
    );
  }

  const requestId = crypto.randomUUID();
  const payload = {
    runtimeSpec: chosen.key,
  };
  if (version) {
    payload.version = version;
  }

  const res = await colabApiFetch(`/v1beta/runtimes?requestId=${encodeURIComponent(requestId)}`, {
    method: 'POST',
    body: payload,
    interactive,
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, `创建 ${accelerator} 运行时失败`);
  }

  const createdOrOp = JSON.parse(rawText);
  const finalRuntimeObj =
    createdOrOp?.name?.startsWith('operations/') || 'done' in createdOrOp
      ? await waitForOperation(createdOrOp, { interactive })
      : createdOrOp;

  if (finalRuntimeObj?.name && finalRuntimeObj?.connectionInfo) {
    return normalizeRuntimeObject(finalRuntimeObj);
  }
  if (finalRuntimeObj?.name) {
    return getRuntime(finalRuntimeObj.name, { interactive });
  }

  // Fallback: fetch active runtimes list to locate newly created runtime
  const active = await listRuntimes({ interactive });
  if (active.length > 0) {
    return active[active.length - 1];
  }
  throw new ColabApiError('创建运行时请求已返回，但未能解析运行时连接信息。', {
    code: 'RUNTIME_MISSING',
  });
}

export async function deleteRuntime(
  runtimeName,
  { allowMissing = true, interactive = true } = {},
) {
  const normalized = normalizeRuntimeName(runtimeName);
  if (!normalized) {
    throw new ColabApiError('请提供要销毁的运行时名称', { code: 'INVALID_ARGUMENT' });
  }
  const query = allowMissing ? '?allowMissing=true' : '';
  const res = await colabApiFetch(`/v1beta/${normalized}${query}`, {
    method: 'DELETE',
    interactive,
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw parseGoogleApiError(rawText, res.status, `销毁运行时 ${normalized} 失败`);
  }
  return { deleted: true, runtime: normalized };
}

async function resolveRuntimeConnection(runtimeName) {
  let target;
  if (runtimeName) {
    target = await getRuntime(runtimeName, { interactive: true });
  } else {
    const active = await listRuntimes({ interactive: true });
    if (active.length === 0) {
      throw new ColabApiError('当前没有活跃的 Colab 运行时，请先创建运行时或使用 colab_auto_run。', {
        code: 'NO_ACTIVE_RUNTIME',
      });
    }
    target = active[0];
  }

  // Refresh connectionInfo if expiring within 2 minutes
  const expMs = target.connectionInfo?.expireTime
    ? Date.parse(target.connectionInfo.expireTime)
    : NaN;
  if (Number.isFinite(expMs) && expMs - Date.now() <= 120_000 && target.name) {
    target = await getRuntime(target.name, { interactive: true });
  }

  if (!target.connectionInfo?.url || !target.connectionInfo?.token) {
    throw new ColabApiError(`运行时 "${target.name}" 缺少有效的 connectionInfo 连接凭据`, {
      code: 'MISSING_CONNECTION_INFO',
    });
  }

  return {
    endpoint: target.name,
    runtimeId: target.runtimeId,
    accelerator: target.accelerator,
    url: target.connectionInfo.url,
    token: target.connectionInfo.token,
    expireTime: target.connectionInfo.expireTime,
  };
}

function buildRuntimeUrl(baseUrl, subPath, extraParams = {}) {
  const cleanBase = String(baseUrl).replace(/\/+$/, '');
  const cleanSub = String(subPath).replace(/^\/+/, '');
  const u = new URL(`${cleanBase}/${cleanSub}`);
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null) {
      u.searchParams.set(k, String(v));
    }
  }
  return u.toString();
}

function buildRuntimeHeaders(proxyToken, extra = {}) {
  return {
    'User-Agent': CLIENT_USER_AGENT,
    'X-Colab-Runtime-Proxy-Token': proxyToken,
    ...extra,
  };
}

async function ensureKernel(proxyUrl, proxyToken, preferredKernelId) {
  const headers = buildRuntimeHeaders(proxyToken, {
    'Content-Type': 'application/json',
  });

  if (preferredKernelId) {
    const checkUrl = buildRuntimeUrl(
      proxyUrl,
      `api/kernels/${encodeURIComponent(preferredKernelId)}`,
    );
    const checkRes = await fetch(checkUrl, { method: 'GET', headers });
    if (checkRes.ok) {
      return preferredKernelId;
    }
  }

  const listUrl = buildRuntimeUrl(proxyUrl, 'api/kernels');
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
  const wsUrl = new URL(
    `${wsProto}//${httpUrl.host}${basePath}/api/kernels/${encodeURIComponent(kernelId)}/channels`,
  );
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
          const tb = Array.isArray(content.traceback)
            ? content.traceback.map(stripAnsi).join('\n')
            : '';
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
        // ignore non-JSON frames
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
  const endpoint = buildRuntimeUrl(conn.url, `api/contents/${encodedPath}`);

  const buffer = await fs.readFile(localPath);
  const totalBytes = buffer.byteLength;
  const headers = buildRuntimeHeaders(conn.token, {
    'Content-Type': 'application/json',
  });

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
  const filesUrl = buildRuntimeUrl(conn.url, `files/${encodedPath}`);
  const headers = buildRuntimeHeaders(conn.token);

  let data;
  const res = await fetch(filesUrl, { method: 'GET', headers });
  if (res.ok) {
    data = Buffer.from(await res.arrayBuffer());
  } else if (res.status === 404) {
    const contentsUrl = buildRuntimeUrl(conn.url, `api/contents/${encodedPath}`, {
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
