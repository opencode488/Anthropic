import { createClient } from '@supabase/supabase-js';

export function getSupabaseUrl() {
  return (
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    ''
  );
}

export function getSupabaseServiceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
}

export function isSupabaseConfigured() {
  return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
}

export function getSupabaseAdmin() {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceKey();
  if (!url || !key) {
    throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }

  if (
    !globalThis.__agentAiSupabaseAdmin ||
    globalThis.__agentAiSupabaseAdminUrl !== url ||
    globalThis.__agentAiSupabaseAdminKey !== key
  ) {
    globalThis.__agentAiSupabaseAdmin = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    globalThis.__agentAiSupabaseAdminUrl = url;
    globalThis.__agentAiSupabaseAdminKey = key;
  }

  return globalThis.__agentAiSupabaseAdmin;
}

