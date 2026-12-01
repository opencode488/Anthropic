import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { shouldUseSupabase } from './userStore.js';

const DEFAULT_SETTINGS = {
  systemPrompt: '',
  language: 'auto',
  temperature: 0.7,
  maxTokens: 4096,
  toolsEnabled: true,
  webSearchEnabled: true,
  memoryEnabled: true,
};

function getSettingsPath(userId = 'default') {
  if (!userId || userId === 'default') {
    return path.join(process.cwd(), 'data', 'settings.json');
  }
  return path.join(process.cwd(), 'data', 'users', userId, 'settings.json');
}

export function sanitizeSettings(input = {}) {
  const validLanguages = new Set(['auto', 'id', 'en']);

  // Keep cost-sensitive parameters (maxTokens, temperature, tools, systemPrompt) locked server-side
  return {
    systemPrompt: DEFAULT_SETTINGS.systemPrompt,
    language: validLanguages.has(input.language) ? input.language : DEFAULT_SETTINGS.language,
    temperature: DEFAULT_SETTINGS.temperature,
    maxTokens: DEFAULT_SETTINGS.maxTokens,
    toolsEnabled: DEFAULT_SETTINGS.toolsEnabled,
    webSearchEnabled: DEFAULT_SETTINGS.webSearchEnabled,
    memoryEnabled:
      typeof input.memoryEnabled === 'boolean'
        ? input.memoryEnabled
        : DEFAULT_SETTINGS.memoryEnabled,
  };
}

export async function getSettings(userId = 'default') {
  if (shouldUseSupabase(userId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_settings')
      .select('language, memory_enabled')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings({
      language: data.language,
      memoryEnabled: data.memory_enabled,
    });
  }

  const filePath = getSettingsPath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return sanitizeSettings(JSON.parse(raw));
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { ...DEFAULT_SETTINGS };
    }
    throw err;
  }
}

export async function saveSettings(input, userId = 'default') {
  const current = await getSettings(userId);
  const allowedTenantPatch = {};
  if (typeof input?.language === 'string') {
    allowedTenantPatch.language = input.language;
  }
  if (typeof input?.memoryEnabled === 'boolean') {
    allowedTenantPatch.memoryEnabled = input.memoryEnabled;
  }

  const next = sanitizeSettings({ ...current, ...allowedTenantPatch });

  if (shouldUseSupabase(userId)) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('app_settings').upsert(
      {
        user_id: userId,
        language: next.language,
        memory_enabled: next.memoryEnabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
    return next;
  }

  const filePath = getSettingsPath(userId);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(next, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
  return next;
}
