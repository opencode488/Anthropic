import fs from 'fs/promises';
import path from 'path';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js';
import { getDataRoot } from './dataDir.js';

const DEFAULT_CONFIG = {
  broadcastActive: false,
  broadcastMessage: '',
  broadcastType: 'info',
  adminContactUrl: '',
  adminContactLabel: 'Hubungi Admin',
};

const CONFIG_KEY = 'workspace';

function getLocalConfigPath() {
  return path.join(/*turbopackIgnore: true*/ getDataRoot(), 'workspace-config.json');
}

function normalizeConfig(raw = {}) {
  const broadcastType = raw.broadcastType === 'warning' ? 'warning' : 'info';
  let contactUrl = String(raw.adminContactUrl || '').trim().slice(0, 300);
  if (contactUrl && !/^(https?:\/\/|mailto:|tel:)/i.test(contactUrl)) {
    // Allow wa.me shorthand or plain digits (convert Indonesian/phone digits to wa.me)
    const digits = contactUrl.replace(/[^\d+]/g, '').replace(/^\+/, '');
    if (/^\d{8,16}$/.test(digits)) {
      contactUrl = `https://wa.me/${digits.startsWith('0') ? `62${digits.slice(1)}` : digits}`;
    } else if (/^wa\.me\//i.test(contactUrl)) {
      contactUrl = `https://${contactUrl}`;
    } else {
      contactUrl = '';
    }
  }

  return {
    broadcastActive: Boolean(raw.broadcastActive),
    broadcastMessage: String(raw.broadcastMessage || '').trim().slice(0, 400),
    broadcastType,
    adminContactUrl: contactUrl,
    adminContactLabel:
      String(raw.adminContactLabel || '').trim().slice(0, 40) || 'Hubungi Admin',
  };
}

export async function getWorkspaceConfig() {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('app_config')
        .select('value')
        .eq('key', CONFIG_KEY)
        .maybeSingle();

      if (!error && data?.value) {
        return normalizeConfig(data.value);
      }
      if (!error && !data) {
        return { ...DEFAULT_CONFIG };
      }
      // Fall through to local fallback if table not yet created
    } catch {
      // Fall through cleanly
    }
  }

  try {
    const raw = await fs.readFile(getLocalConfigPath(), 'utf8');
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveWorkspaceConfig(patch = {}) {
  const current = await getWorkspaceConfig();
  const next = normalizeConfig({ ...current, ...patch });

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('app_config').upsert(
      {
        key: CONFIG_KEY,
        value: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    if (!error) {
      return next;
    }
    if (/app_config|does not exist/i.test(error.message || '')) {
      throw new Error(
        'Jalankan migrasi SQL supabase/migrations/004_workspace_enhancements.sql di Supabase terlebih dahulu.'
      );
    }
    throw new Error(error.message);
  }

  const filePath = getLocalConfigPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

