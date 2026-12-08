import crypto from 'crypto';
import { cookies } from 'next/headers';
import { isSupabaseConfigured } from './supabaseAdmin.js';
import { getActiveUserById, isUuid } from './userStore.js';

const SESSION_COOKIE = 'agent_ai_session';
const SAFE_USER_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function safeTimingEqual(aStr, bStr) {
  const a = Buffer.from(String(aStr || ''));
  const b = Buffer.from(String(bStr || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function getAdminCredentials() {
  return {
    username: process.env.ADMIN_USERNAME?.trim() || '',
    password: process.env.ADMIN_PASSWORD?.trim() || '',
  };
}

export function getAdminAccessToken() {
  return process.env.ADMIN_ACCESS_TOKEN?.trim() || '';
}

export function isAdminConfigured() {
  const creds = getAdminCredentials();
  return Boolean((creds.username && creds.password) || getAdminAccessToken());
}

function getSigningSecret() {
  const creds = getAdminCredentials();
  return (
    process.env.APP_AUTH_SECRET?.trim() ||
    creds.password ||
    getAdminAccessToken() ||
    process.env.APP_ACCESS_PIN?.trim() ||
    'local-dev-secret'
  );
}

export function isAuthEnabled() {
  return Boolean(
    isAdminConfigured() ||
      isSupabaseConfigured() ||
      (process.env.APP_ACCESS_PIN && process.env.APP_ACCESS_PIN.trim())
  );
}

export function sanitizeUserId(raw) {
  if (isUuid(raw)) return raw;
  const cleaned = String(raw || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return SAFE_USER_RE.test(cleaned) ? cleaned : 'default';
}

export function verifyAdminCredentials(inputUsername, inputPassword) {
  const creds = getAdminCredentials();
  if (creds.username && creds.password) {
    return (
      safeTimingEqual(String(inputUsername || '').trim(), creds.username) &&
      safeTimingEqual(String(inputPassword || '').trim(), creds.password)
    );
  }
  const fallbackToken = getAdminAccessToken();
  if (fallbackToken) {
    return safeTimingEqual(String(inputPassword || '').trim(), fallbackToken);
  }
  return false;
}

export function signSessionToken({ userId, role = 'user', userName = '', sessionVersion = null }) {
  const safeUser = sanitizeUserId(userId);
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payloadObj = { userId: safeUser, role, userName, exp };
  if (Number.isInteger(sessionVersion)) {
    payloadObj.sv = sessionVersion;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.exp || Date.now() > parsed.exp) {
      return null;
    }
    return {
      userId: sanitizeUserId(parsed.userId),
      role: parsed.role === 'admin' ? 'admin' : 'user',
      userName: parsed.userName || parsed.userId,
      sessionVersion: Number.isInteger(parsed.sv) ? parsed.sv : null,
    };
  } catch {
    return null;
  }
}

export async function getAuthContext() {
  const authRequired = isAuthEnabled();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const verified = verifySessionToken(token);

  if (!authRequired) {
    return {
      authRequired: false,
      authenticated: true,
      role: 'user',
      userId: verified?.userId || 'default',
      userName: 'Workspace',
    };
  }

  if (!verified) {
    return {
      authRequired: true,
      authenticated: false,
      role: null,
      userId: null,
      userName: '',
    };
  }

  if (verified.role === 'admin') {
    if (!isAdminConfigured()) {
      return {
        authRequired: true,
        authenticated: false,
        role: null,
        userId: null,
        userName: '',
      };
    }
    const creds = getAdminCredentials();
    return {
      authRequired: true,
      authenticated: true,
      role: 'admin',
      userId: 'admin',
      userName: creds.username || 'Admin',
      storageLimitMb: 2048,
    };
  }

  // Enforce active, non-expired & current session version in Supabase for tenant sessions
  if (isSupabaseConfigured() && isUuid(verified.userId)) {
    const liveUser = await getActiveUserById(verified.userId);
    const sessionRevoked =
      liveUser &&
      verified.sessionVersion !== null &&
      Number.isInteger(liveUser.session_version) &&
      liveUser.session_version !== verified.sessionVersion;

    if (!liveUser || sessionRevoked) {
      return {
        authRequired: true,
        authenticated: false,
        role: null,
        userId: null,
        userName: '',
      };
    }
    return {
      authRequired: true,
      authenticated: true,
      role: 'user',
      userId: liveUser.id,
      userName: liveUser.name,
      expiresAt: liveUser.expires_at,
      dailyLimit: liveUser.daily_limit ?? 50,
      storageLimitMb: liveUser.storage_limit_mb ?? 100,
    };
  }

  return {
    authRequired: true,
    authenticated: true,
    role: 'user',
    userId: verified.userId,
    userName: verified.userName || verified.userId,
  };
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE;
