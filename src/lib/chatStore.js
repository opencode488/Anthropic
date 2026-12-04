import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { shouldUseSupabase, resolveStorageUserId } from './userStore.js';
import { getUserDataPath } from './dataDir.js';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function getChatsDir(userId = 'default') {
  return getUserDataPath(userId, 'chats');
}

async function ensureChatsDir(userId = 'default') {
  await fs.mkdir(getChatsDir(userId), { recursive: true });
}

function getChatFilePath(id, userId = 'default') {
  if (!id || !VALID_ID_RE.test(id)) {
    throw new Error('Invalid chat ID');
  }
  return path.join(getChatsDir(userId), `${id}.json`);
}

function deriveChatTitle(messages, explicitTitle) {
  if (explicitTitle && explicitTitle.trim()) {
    return explicitTitle.trim().slice(0, 80);
  }
  const firstUser = (messages || []).find((m) => m.role === 'user');
  if (!firstUser) return 'New chat';

  const text = typeof firstUser.content === 'string' ? firstUser.content.trim() : '';
  if (text) {
    return text.length > 54 ? `${text.slice(0, 54)}...` : text;
  }

  if (firstUser.attachments?.length > 0) {
    const firstAtt = firstUser.attachments[0].name || 'attachment';
    return firstUser.attachments.length > 1
      ? `${firstAtt} (+${firstUser.attachments.length - 1})`
      : firstAtt;
  }

  return 'New chat';
}

export async function listChats(userId = 'default') {
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    let res = await supabase
      .from('app_chats')
      .select('id, title, provider, model, created_at, updated_at, messages, is_pinned')
      .eq('user_id', storageUserId)
      .order('updated_at', { ascending: false });

    if (res.error && /is_pinned/i.test(res.error.message || '')) {
      res = await supabase
        .from('app_chats')
        .select('id, title, provider, model, created_at, updated_at, messages')
        .eq('user_id', storageUserId)
        .order('updated_at', { ascending: false });
    }

    if (res.error) throw new Error(res.error.message);

    return (res.data || [])
      .map((row) => ({
        id: row.id,
        title: row.title || 'New chat',
        provider: row.provider || '',
        model: row.model || '',
        createdAt: row.created_at || row.updated_at || '',
        updatedAt: row.updated_at || row.created_at || '',
        messageCount: Array.isArray(row.messages) ? row.messages.length : 0,
        isPinned: Boolean(row.is_pinned),
      }))
      .sort((a, b) => {
        const pinDiff = Number(b.isPinned) - Number(a.isPinned);
        if (pinDiff !== 0) return pinDiff;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }

  const dir = getChatsDir(userId);
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
  const files = entries.filter((e) => e.isFile() && e.name.endsWith('.json'));

  const summaries = await Promise.all(
    files.map(async (entry) => {
      try {
        const raw = await fs.readFile(
          /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, entry.name),
          'utf8'
        );
        const parsed = JSON.parse(raw);
        return {
          id: parsed.id,
          title: parsed.title || 'New chat',
          provider: parsed.provider || '',
          model: parsed.model || '',
          createdAt: parsed.createdAt || parsed.updatedAt || '',
          updatedAt: parsed.updatedAt || parsed.createdAt || '',
          messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
          isPinned: Boolean(parsed.isPinned),
        };
      } catch {
        return null;
      }
    })
  );

  return summaries
    .filter(Boolean)
    .sort((a, b) => {
      const pinDiff = Number(b.isPinned) - Number(a.isPinned);
      if (pinDiff !== 0) return pinDiff;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}

export async function getChat(id, userId = 'default') {
  if (!id || !VALID_ID_RE.test(id)) {
    return null;
  }

  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_chats')
      .select('id, title, provider, model, messages, created_at, updated_at')
      .eq('id', id)
      .eq('user_id', storageUserId)
      .maybeSingle();

    if (error || !data) return null;
    return {
      id: data.id,
      title: data.title,
      provider: data.provider,
      model: data.model,
      messages: Array.isArray(data.messages) ? data.messages : [],
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  try {
    const raw = await fs.readFile(getChatFilePath(id, userId), 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function saveChat({ id, title, provider, model, messages }, userId = 'default') {
  const storageUserId = await resolveStorageUserId(userId);
  let safeId = id && VALID_ID_RE.test(id) ? id : crypto.randomUUID();
  const existing = await getChat(safeId, storageUserId);
  const now = new Date().toISOString();
  const normalizedMessages = Array.isArray(messages)
    ? messages
    : (existing?.messages || []);

  if (shouldUseSupabase(storageUserId) && id && !existing) {
    // Prevent overwriting another user's chat ID on conflict
    const supabase = getSupabaseAdmin();
    const { data: conflictRow } = await supabase
      .from('app_chats')
      .select('id')
      .eq('id', safeId)
      .maybeSingle();
    if (conflictRow) {
      safeId = crypto.randomUUID();
    }
  }

  const chatRecord = {
    id: safeId,
    title: deriveChatTitle(normalizedMessages, title || existing?.title),
    provider: provider || existing?.provider || '',
    model: model || existing?.model || '',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    messages: normalizedMessages,
  };

  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    if (existing) {
      const { error } = await supabase
        .from('app_chats')
        .update({
          title: chatRecord.title,
          provider: chatRecord.provider,
          model: chatRecord.model,
          messages: chatRecord.messages,
          updated_at: chatRecord.updatedAt,
        })
        .eq('id', chatRecord.id)
        .eq('user_id', storageUserId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('app_chats').insert({
        id: chatRecord.id,
        user_id: storageUserId,
        title: chatRecord.title,
        provider: chatRecord.provider,
        model: chatRecord.model,
        messages: chatRecord.messages,
        created_at: chatRecord.createdAt,
        updated_at: chatRecord.updatedAt,
      });
      if (error) throw new Error(error.message);
    }
    return chatRecord;
  }

  await ensureChatsDir(userId);
  const filePath = getChatFilePath(safeId, userId);
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(chatRecord, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);

  return chatRecord;
}

export async function renameChat(id, rawTitle, userId = 'default') {
  if (!id || !VALID_ID_RE.test(id)) {
    return null;
  }
  const cleanTitle = String(rawTitle || '').trim().slice(0, 80);
  if (!cleanTitle) {
    throw new Error('Chat title cannot be empty');
  }

  const updatedAt = new Date().toISOString();
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_chats')
      .update({ title: cleanTitle, updated_at: updatedAt })
      .eq('id', id)
      .eq('user_id', storageUserId)
      .select('id, title, updated_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: data.id,
      title: data.title,
      updatedAt: data.updated_at || updatedAt,
    };
  }

  const existing = await getChat(id, userId);
  if (!existing) return null;
  const nextRecord = { ...existing, title: cleanTitle, updatedAt };
  await ensureChatsDir(userId);
  const filePath = getChatFilePath(id, userId);
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(nextRecord, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
  return { id, title: cleanTitle, updatedAt };
}

export async function pinChat(id, isPinned, userId = 'default') {
  if (!id || !VALID_ID_RE.test(id)) {
    return null;
  }
  const pinnedFlag = Boolean(isPinned);
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_chats')
      .update({ is_pinned: pinnedFlag })
      .eq('id', id)
      .eq('user_id', storageUserId)
      .select('id, is_pinned')
      .maybeSingle();
    if (error) {
      if (/is_pinned/i.test(error.message || '')) {
        throw new Error(
          'Jalankan migrasi SQL supabase/migrations/004_workspace_enhancements.sql di Supabase terlebih dahulu.'
        );
      }
      throw new Error(error.message);
    }
    if (!data) return null;
    return { id: data.id, isPinned: Boolean(data.is_pinned) };
  }

  const existing = await getChat(id, userId);
  if (!existing) return null;
  const nextRecord = { ...existing, isPinned: pinnedFlag };
  await ensureChatsDir(userId);
  const filePath = getChatFilePath(id, userId);
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(nextRecord, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
  return { id, isPinned: pinnedFlag };
}

export async function deleteChat(id, userId = 'default') {
  if (!id || !VALID_ID_RE.test(id)) {
    return false;
  }

  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('app_chats')
      .delete()
      .eq('id', id)
      .eq('user_id', storageUserId);
    if (error) throw new Error(error.message);
    return true;
  }

  try {
    await fs.unlink(getChatFilePath(id, userId));
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
}

export async function listRecentAttachments(userId = 'default', limit = 25) {
  const storageUserId = await resolveStorageUserId(userId);
  if (shouldUseSupabase(storageUserId)) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_chats')
      .select('title, updated_at, messages')
      .eq('user_id', storageUserId)
      .order('updated_at', { ascending: false })
      .limit(15);

    if (error) throw new Error(error.message);
    return extractAttachmentsFromChats(data || [], limit);
  }

  const summaries = await listChats(userId);
  const recentChats = summaries.slice(0, 15);
  const loadedChats = [];
  for (const summary of recentChats) {
    const chat = await getChat(summary.id, userId);
    if (chat) loadedChats.push(chat);
  }
  return extractAttachmentsFromChats(loadedChats, limit);
}

function extractAttachmentsFromChats(chats, limit) {
  const seen = new Set();
  const files = [];

  for (const chat of chats) {
    if (!Array.isArray(chat?.messages)) continue;
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const msg = chat.messages[i];
      if (!Array.isArray(msg.attachments)) continue;

      for (const att of msg.attachments) {
        if (!att?.name) continue;
        const dedupeKey = `${att.kind}:${att.name}:${att.size || 0}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        files.push({
          ...att,
          chatTitle: chat.title || 'Untitled chat',
          updatedAt: chat.updatedAt || chat.updated_at || '',
        });

        if (files.length >= limit) {
          return files;
        }
      }
    }
  }

  return files;
}
