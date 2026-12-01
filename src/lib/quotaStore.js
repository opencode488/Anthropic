import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { shouldUseSupabase } from './userStore.js';
import { getDataRoot } from './dataDir.js';

export const DEFAULT_DAILY_LIMIT = 50;

function getUsageFilePath() {
  return path.join(getDataRoot(), 'daily_usage.json');
}

export function getTodayJakartaDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function readLocalUsageMap() {
  try {
    const raw = await fs.readFile(getUsageFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    if (err?.code === 'ENOENT') return {};
    throw err;
  }
}

async function writeLocalUsageMap(map) {
  const usageFile = getUsageFilePath();
  await fs.mkdir(path.dirname(usageFile), { recursive: true });
  const tempPath = `${usageFile}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(map, null, 2), 'utf8');
  await fs.rename(tempPath, usageFile);
}

export async function getUserQuotaStatus(userId, dailyLimit = DEFAULT_DAILY_LIMIT, role = 'user') {
  const today = getTodayJakartaDate();
  if (role === 'admin') {
    return {
      unlimited: true,
      limit: null,
      used: 0,
      remaining: null,
      date: today,
    };
  }

  const limit = Math.max(1, Number(dailyLimit) || DEFAULT_DAILY_LIMIT);

  if (shouldUseSupabase(userId)) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('app_daily_usage')
        .select('prompt_count')
        .eq('user_id', userId)
        .eq('usage_date', today)
        .maybeSingle();

      if (!error) {
        const used = Number(data?.prompt_count || 0);
        return {
          unlimited: false,
          limit,
          used,
          remaining: Math.max(0, limit - used),
          date: today,
        };
      }
    } catch {
      // Fallback to local usage file if table migration has not been run yet
    }
  }

  const map = await readLocalUsageMap();
  const used = Number(map[`${userId}:${today}`] || 0);
  return {
    unlimited: false,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    date: today,
  };
}

export async function consumePromptQuota(userId, dailyLimit = DEFAULT_DAILY_LIMIT, role = 'user') {
  const today = getTodayJakartaDate();
  if (role === 'admin') {
    return {
      allowed: true,
      unlimited: true,
      limit: null,
      used: 0,
      remaining: null,
      date: today,
    };
  }

  const limit = Math.max(1, Number(dailyLimit) || DEFAULT_DAILY_LIMIT);

  if (shouldUseSupabase(userId)) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('app_daily_usage')
        .select('prompt_count')
        .eq('user_id', userId)
        .eq('usage_date', today)
        .maybeSingle();

      if (!error) {
        const currentUsed = Number(data?.prompt_count || 0);
        if (currentUsed >= limit) {
          return {
            allowed: false,
            unlimited: false,
            limit,
            used: currentUsed,
            remaining: 0,
            date: today,
          };
        }

        const nextUsed = currentUsed + 1;
        const { error: upsertError } = await supabase.from('app_daily_usage').upsert(
          {
            user_id: userId,
            usage_date: today,
            prompt_count: nextUsed,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,usage_date' }
        );

        if (!upsertError) {
          return {
            allowed: true,
            unlimited: false,
            limit,
            used: nextUsed,
            remaining: Math.max(0, limit - nextUsed),
            date: today,
          };
        }
      }
    } catch {
      // Fallback to local usage file if migration has not been run yet
    }
  }

  const map = await readLocalUsageMap();
  const key = `${userId}:${today}`;
  const currentUsed = Number(map[key] || 0);
  if (currentUsed >= limit) {
    return {
      allowed: false,
      unlimited: false,
      limit,
      used: currentUsed,
      remaining: 0,
      date: today,
    };
  }

  const nextUsed = currentUsed + 1;
  map[key] = nextUsed;
  await writeLocalUsageMap(map);
  return {
    allowed: true,
    unlimited: false,
    limit,
    used: nextUsed,
    remaining: Math.max(0, limit - nextUsed),
    date: today,
  };
}

