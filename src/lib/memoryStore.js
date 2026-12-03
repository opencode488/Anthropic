import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { shouldUseSupabase, resolveStorageUserId } from './userStore.js';
import { getUserDataPath } from './dataDir.js';

const MAX_MEMORIES = 50;

function getMemoryPath(userId = 'default') {
  return getUserDataPath(userId, 'memory.json');
}

async function writeAtomic(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
}

export async function listMemories(userId = 'default') {
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_memories')
      .select('id, fact, created_at')
      .eq('user_id', storageUserId)
      .order('created_at', { ascending: false })
      .limit(MAX_MEMORIES);

    if (error) throw new Error(error.message);
    return (data || []).map((row) => ({
      id: row.id,
      fact: row.fact,
      createdAt: row.created_at,
    }));
  }

  const filePath = getMemoryPath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

export async function addMemory(fact, userId = 'default') {
  const cleaned = typeof fact === 'string' ? fact.trim().slice(0, 400) : '';
  if (!cleaned) {
    throw new Error('Memory fact cannot be empty');
  }

  const storageUserId = await resolveStorageUserId(userId);
  const existing = await listMemories(storageUserId);
  const duplicate = existing.find(
    (item) => item.fact.toLowerCase() === cleaned.toLowerCase()
  );
  if (duplicate) {
    return { item: duplicate, items: existing, duplicate: true };
  }

  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_memories')
      .insert({ user_id: storageUserId, fact: cleaned })
      .select('id, fact, created_at')
      .single();

    if (error) throw new Error(error.message);
    const item = { id: data.id, fact: data.fact, createdAt: data.created_at };
    const items = [item, ...existing].slice(0, MAX_MEMORIES);
    return { item, items, duplicate: false };
  }

  const item = {
    id: crypto.randomUUID(),
    fact: cleaned,
    createdAt: new Date().toISOString(),
  };

  const next = [item, ...existing].slice(0, MAX_MEMORIES);
  await writeAtomic(getMemoryPath(userId), next);
  return { item, items: next, duplicate: false };
}

export async function deleteMemory(id, userId = 'default') {
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('app_memories')
      .delete()
      .eq('id', id)
      .eq('user_id', storageUserId);
    if (error) throw new Error(error.message);
    const items = await listMemories(storageUserId);
    return { deleted: true, items };
  }

  const existing = await listMemories(userId);
  const next = existing.filter((item) => item.id !== id);
  if (next.length === existing.length) {
    return { deleted: false, items: existing };
  }
  await writeAtomic(getMemoryPath(userId), next);
  return { deleted: true, items: next };
}

export async function clearMemories(userId = 'default') {
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('app_memories')
      .delete()
      .eq('user_id', storageUserId);
    if (error) throw new Error(error.message);
    return [];
  }

  await writeAtomic(getMemoryPath(userId), []);
  return [];
}
