import crypto from 'crypto';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ADMIN_STORAGE_UUID = '00000000-0000-4000-8000-000000000001';

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function shouldUseSupabase(userId) {
  return isSupabaseConfigured() && isUuid(userId);
}

async function ensureAdminStorageRow() {
  if (!isSupabaseConfigured()) return false;
  if (globalThis.__agentAiAdminRowReady) return true;

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from('app_users')
    .select('id')
    .eq('id', ADMIN_STORAGE_UUID)
    .maybeSingle();

  if (!data) {
    const adminName = (process.env.ADMIN_USERNAME || 'admin').trim() || 'admin';
    const { error } = await supabase.from('app_users').upsert(
      {
        id: ADMIN_STORAGE_UUID,
        name: `__admin_${adminName}__`,
        token_hash: '__admin_internal_no_token_login__',
        token_preview: 'admin',
        is_active: false,
      },
      { onConflict: 'id' }
    );
    if (error) {
      return false;
    }
  }

  globalThis.__agentAiAdminRowReady = true;
  return true;
}

/**
 * Map logical user IDs ('admin' or tenant UUID) to the persistent Supabase user UUID
 * so admin chats, settings, and memories also survive browser close and serverless restarts.
 */
export async function resolveStorageUserId(userId) {
  if (!isSupabaseConfigured()) return userId;
  if (isUuid(userId)) return userId;
  if (userId === 'admin') {
    const ok = await ensureAdminStorageRow();
    return ok ? ADMIN_STORAGE_UUID : userId;
  }
  return userId;
}

export function generateUserToken() {
  return `tok_${crypto.randomBytes(18).toString('hex')}`;
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '').trim()).digest('hex');
}

export function buildTokenPreview(token) {
  const s = String(token || '').trim();
  if (s.length <= 12) return `${s.slice(0, 4)}••••`;
  return `${s.slice(0, 8)}••••${s.slice(-4)}`;
}

export function isUserExpired(user) {
  if (!user?.expires_at) return false;
  return new Date(user.expires_at).getTime() <= Date.now();
}

export async function authenticateUserCredentials(rawUsername, rawPassword) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase belum dikonfigurasi di .env.local');
  }
  const cleanedUsername = String(rawUsername || '').trim().toLowerCase();
  const cleanedToken = String(rawPassword || '').trim();
  if (!cleanedUsername || !cleanedToken) {
    return { ok: false, reason: 'Username and password are required' };
  }

  const supabase = getSupabaseAdmin();
  const tokenHash = hashToken(cleanedToken);

  const { data: user, error } = await supabase
    .from('app_users')
    .select('*')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!user || user.name.trim().toLowerCase() !== cleanedUsername) {
    return { ok: false, reason: 'Invalid username or password' };
  }
  if (!user.is_active) {
    return { ok: false, reason: 'This account has been suspended by admin' };
  }
  if (isUserExpired(user)) {
    return { ok: false, reason: 'This account has expired' };
  }

  const nowIso = new Date().toISOString();
  const hasSessionVersion = Number.isInteger(user.session_version);
  const enforceSingleSession = user.single_session !== false;
  const nextSessionVersion = hasSessionVersion
    ? enforceSingleSession
      ? user.session_version + 1
      : user.session_version
    : null;

  const loginUpdate = { last_login_at: nowIso };
  if (nextSessionVersion !== null && enforceSingleSession) {
    loginUpdate.session_version = nextSessionVersion;
  }

  await supabase.from('app_users').update(loginUpdate).eq('id', user.id);

  return {
    ok: true,
    user: {
      ...sanitizePublicUser(user),
      session_version: nextSessionVersion,
    },
  };
}

function sanitizePublicUser(row) {
  if (!row) return null;
  const { token_hash: _ignored, ...safe } = row;
  return {
    ...safe,
    daily_limit: Number(safe.daily_limit) || 50,
    storage_limit_mb: Number(safe.storage_limit_mb) || 100,
    single_session: safe.single_session !== false,
    session_version: Number.isInteger(safe.session_version) ? safe.session_version : null,
  };
}

export async function getActiveUserById(userId) {
  if (!isSupabaseConfigured() || !isUuid(userId)) {
    return null;
  }
  const supabase = getSupabaseAdmin();
  const { data: user, error } = await supabase
    .from('app_users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !user || !user.is_active || isUserExpired(user)) {
    return null;
  }
  return sanitizePublicUser(user);
}

function getTodayWibDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function listUsers() {
  if (!isSupabaseConfigured()) {
    return [];
  }
  const supabase = getSupabaseAdmin();
  const today = getTodayWibDate();

  const [{ data: users, error }, { data: chatRows }, usageRes] = await Promise.all([
    supabase
      .from('app_users')
      .select('*')
      .neq('id', ADMIN_STORAGE_UUID)
      .order('created_at', { ascending: false }),
    supabase.from('app_chats').select('user_id').neq('user_id', ADMIN_STORAGE_UUID),
    supabase
      .from('app_daily_usage')
      .select('user_id, prompt_count')
      .eq('usage_date', today),
  ]);

  if (error) {
    throw new Error(error.message);
  }

  const chatCounts = new Map();
  for (const row of chatRows || []) {
    chatCounts.set(row.user_id, (chatCounts.get(row.user_id) || 0) + 1);
  }

  const usageCounts = new Map();
  if (!usageRes?.error) {
    for (const row of usageRes.data || []) {
      usageCounts.set(row.user_id, Number(row.prompt_count || 0));
    }
  }

  return (users || []).map((u) => {
    const clean = sanitizePublicUser(u);
    return {
      ...clean,
      chat_count: chatCounts.get(u.id) || 0,
      prompts_used: usageCounts.get(u.id) || 0,
      is_expired: isUserExpired(u),
    };
  });
}

export async function createUser({
  name,
  durationDays = 30,
  expiresAt = null,
  dailyLimit = 50,
  storageLimitMb = 100,
}) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured');
  }
  const cleanedName = String(name || '').trim().slice(0, 80);
  if (!cleanedName) {
    throw new Error('Username is required');
  }

  const adminUsername = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  if (adminUsername && cleanedName.toLowerCase() === adminUsername) {
    throw new Error('Username cannot match admin username');
  }

  const supabase = getSupabaseAdmin();
  const { data: existingUsers, error: checkError } = await supabase
    .from('app_users')
    .select('id, name')
    .ilike('name', cleanedName);

  if (checkError) {
    throw new Error(checkError.message);
  }
  if (
    (existingUsers || []).some(
      (u) => u.name.trim().toLowerCase() === cleanedName.toLowerCase()
    )
  ) {
    throw new Error(`Username "${cleanedName}" sudah digunakan`);
  }

  let computedExpiresAt = null;
  if (expiresAt) {
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime())) throw new Error('Invalid expiration date');
    computedExpiresAt = parsed.toISOString();
  } else if (durationDays !== null && durationDays !== '' && Number(durationDays) > 0) {
    computedExpiresAt = new Date(
      Date.now() + Number(durationDays) * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  const safeLimit = Math.min(1000, Math.max(1, Number(dailyLimit) || 50));
  const safeStorageMb = Math.min(5120, Math.max(10, Number(storageLimitMb) || 100));
  const plainToken = generateUserToken();

  const basePayload = {
    name: cleanedName,
    token_hash: hashToken(plainToken),
    token_preview: buildTokenPreview(plainToken),
    is_active: true,
    expires_at: computedExpiresAt,
  };

  let res = await supabase
    .from('app_users')
    .insert({
      ...basePayload,
      daily_limit: safeLimit,
      storage_limit_mb: safeStorageMb,
      single_session: true,
      session_version: 1,
    })
    .select('*')
    .single();

  if (
    res.error &&
    /daily_limit|storage_limit_mb|single_session|session_version/i.test(res.error.message || '')
  ) {
    res = await supabase
      .from('app_users')
      .insert({ ...basePayload, daily_limit: safeLimit })
      .select('*')
      .single();
  }

  if (res.error && res.error.message?.includes('daily_limit')) {
    res = await supabase.from('app_users').insert(basePayload).select('*').single();
  }

  if (res.error) {
    throw new Error(res.error.message);
  }

  return {
    user: {
      ...sanitizePublicUser(res.data),
      chat_count: 0,
      prompts_used: 0,
      is_expired: isUserExpired(res.data),
    },
    plainToken,
  };
}

export async function updateUser(id, patch = {}) {
  if (!isSupabaseConfigured() || !isUuid(id)) {
    throw new Error('Invalid user ID or Supabase not configured');
  }

  const updateFields = {};
  if (typeof patch.name === 'string' && patch.name.trim()) {
    updateFields.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.is_active === 'boolean') {
    updateFields.is_active = patch.is_active;
  }
  if (patch.daily_limit !== undefined) {
    updateFields.daily_limit = Math.min(1000, Math.max(1, Number(patch.daily_limit) || 50));
  }
  if (patch.storage_limit_mb !== undefined) {
    updateFields.storage_limit_mb = Math.min(
      5120,
      Math.max(10, Number(patch.storage_limit_mb) || 100)
    );
  }
  if (patch.expires_at === null) {
    updateFields.expires_at = null;
  } else if (typeof patch.expires_at === 'string' && patch.expires_at.trim()) {
    const parsed = new Date(patch.expires_at);
    if (Number.isNaN(parsed.getTime())) throw new Error('Invalid expiration date');
    updateFields.expires_at = parsed.toISOString();
  } else if (typeof patch.extendDays === 'number' && patch.extendDays > 0) {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from('app_users')
      .select('expires_at')
      .eq('id', id)
      .maybeSingle();
    const baseMs =
      existing?.expires_at && new Date(existing.expires_at).getTime() > Date.now()
        ? new Date(existing.expires_at).getTime()
        : Date.now();
    updateFields.expires_at = new Date(
      baseMs + patch.extendDays * 24 * 60 * 60 * 1000
    ).toISOString();
    updateFields.is_active = true;
  }

  let plainToken = null;
  if (patch.regenerateToken) {
    plainToken = generateUserToken();
    updateFields.token_hash = hashToken(plainToken);
    updateFields.token_preview = buildTokenPreview(plainToken);
  }

  const supabase = getSupabaseAdmin();

  if (typeof patch.single_session === 'boolean') {
    updateFields.single_session = patch.single_session;
  }

  if (patch.forceLogout === true || patch.regenerateToken) {
    const { data: existingSession } = await supabase
      .from('app_users')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (Number.isInteger(existingSession?.session_version)) {
      updateFields.session_version = existingSession.session_version + 1;
    } else if (patch.forceLogout === true) {
      throw new Error(
        'Jalankan migrasi SQL supabase/migrations/003_session_control.sql di Supabase terlebih dahulu.'
      );
    }
  }

  if (patch.resetDailyUsage === true) {
    const today = getTodayWibDate();
    const { error: resetError } = await supabase.from('app_daily_usage').upsert(
      {
        user_id: id,
        usage_date: today,
        prompt_count: 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,usage_date' }
    );
    if (resetError) {
      throw new Error(resetError.message);
    }
  }

  let user;
  if (Object.keys(updateFields).length > 0) {
    const { data, error } = await supabase
      .from('app_users')
      .update(updateFields)
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (/storage_limit_mb/i.test(error.message || '')) {
        throw new Error(
          'Jalankan migrasi SQL supabase/migrations/005_cache_storage.sql di Supabase terlebih dahulu.'
        );
      }
      if (/single_session|session_version/i.test(error.message || '')) {
        throw new Error(
          'Jalankan migrasi SQL supabase/migrations/003_session_control.sql di Supabase terlebih dahulu.'
        );
      }
      throw new Error(error.message);
    }
    user = data;
  } else {
    const { data, error } = await supabase
      .from('app_users')
      .select('*')
      .eq('id', id)
      .single();
    if (error) {
      throw new Error(error.message);
    }
    user = data;
  }

  return {
    user: {
      ...sanitizePublicUser(user),
      ...(patch.resetDailyUsage === true ? { prompts_used: 0 } : {}),
      is_expired: isUserExpired(user),
    },
    plainToken,
  };
}

export async function deleteUser(id) {
  if (!isSupabaseConfigured() || !isUuid(id)) {
    throw new Error('Invalid user ID or Supabase not configured');
  }
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('app_users').delete().eq('id', id);
  if (error) {
    throw new Error(error.message);
  }
  return true;
}
