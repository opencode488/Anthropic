'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Trash2,
  X,
  MessageSquare,
  Search,
  SlidersHorizontal,
  PanelLeft,
  Plus,
  Settings,
  Globe,
  HelpCircle,
  Brain,
  LogOut,
  ChevronDown,
  ChevronRight,
  Monitor,
  Shield,
  Sun,
  Moon,
  AlertTriangle,
  Pencil,
  Check,
  Pin,
  Download,
  Megaphone,
  ExternalLink,
  PanelRightOpen,
  HardDrive,
} from 'lucide-react';
import ModelSelector from '@/components/ModelSelector';
import ChatBox from '@/components/ChatBox';
import SettingsModal from '@/components/SettingsModal';
import AnthropicLogo from '@/components/AnthropicLogo';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import ArtifactWorkspace from '@/components/ArtifactWorkspace';
import { renderMarkdownBlocks } from '@/components/MarkdownRenderer';
import { useThemeMode } from '@/lib/theme';
import { extractArtifactsFromMessages } from '@/lib/artifacts';
import {
  resolveInitialSelection,
  formatModelDisplayName,
  MEMBER_PROVIDER,
  MEMBER_MODEL_ID,
  MEMBER_MODEL_NAME,
} from '@/lib/modelSelection';
import { downloadDocument, formatChatTranscriptMarkdown } from '@/lib/documentExport';

const ACTIVE_CHAT_STORAGE_KEY = 'agent_ai_active_chat_id';
const BACKUP_STORAGE_KEY = 'agent_ai_chat_backup';
const ACTIVE_CHAT_COOKIE = 'agent_ai_chat_id';

function setActiveChatPersistence(chatId) {
  try {
    if (chatId) {
      localStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, chatId);
      document.cookie = `${ACTIVE_CHAT_COOKIE}=${encodeURIComponent(chatId)}; path=/; max-age=2592000; samesite=lax`;
    } else {
      localStorage.removeItem(ACTIVE_CHAT_STORAGE_KEY);
      document.cookie = `${ACTIVE_CHAT_COOKIE}=; path=/; max-age=0; samesite=lax`;
    }
  } catch {
    // Ignore storage quota/cookie errors
  }
}

function saveLocalBackup(chatId, messages) {
  try {
    localStorage.setItem(
      BACKUP_STORAGE_KEY,
      JSON.stringify({ id: chatId || null, messages, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors for large attachments
  }
}

function formatChatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ChatWorkspace({
  initialModelsData = null,
  initialChats = [],
  initialActiveChat = null,
  initialSettings = null,
  initialMemories = [],
  initialQuota = null,
  initialConfig = null,
  authInfo = null,
}) {
  const { theme, setTheme } = useThemeMode();
  const isMember = authInfo?.role !== 'admin';
  const defaultSelection = resolveInitialSelection(initialModelsData);
  const availableModelsSet = new Set(
    (initialModelsData?.providers?.[defaultSelection.provider]?.models || []).map((m) => m.id)
  );
  const restoredModel = isMember
    ? MEMBER_MODEL_ID
    : initialActiveChat?.model && availableModelsSet.has(initialActiveChat.model)
      ? initialActiveChat.model
      : defaultSelection.model;

  const [selectedProvider, setSelectedProvider] = useState(
    isMember ? MEMBER_PROVIDER : initialActiveChat?.provider || defaultSelection.provider
  );
  const [selectedModel, setSelectedModel] = useState(restoredModel);
  const [activeChatId, setActiveChatId] = useState(initialActiveChat?.id || null);
  const [messages, setMessages] = useState(initialActiveChat?.messages || []);
  const [chats, setChats] = useState(initialChats);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [loadingChatId, setLoadingChatId] = useState(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('settings');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [settings, setSettings] = useState(
    initialSettings || {
      systemPrompt: '',
      language: 'auto',
      temperature: 0.7,
      maxTokens: 16384,
      toolsEnabled: true,
      webSearchEnabled: true,
      memoryEnabled: true,
    }
  );
  const [memories, setMemories] = useState(initialMemories);
  const [quota, setQuota] = useState(initialQuota);
  const [expiryBannerDismissed, setExpiryBannerDismissed] = useState(false);
  const [broadcastDismissed, setBroadcastDismissed] = useState(false);
  const [mountNowMs] = useState(() => Date.now());
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingChatFmt, setExportingChatFmt] = useState('');
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [selectedArtifactId, setSelectedArtifactId] = useState(null);
  const [customWorkspaceArtifact, setCustomWorkspaceArtifact] = useState(null);
  const [workspaceWidthPct, setWorkspaceWidthPct] = useState(52);
  const [isResizingWorkspace, setIsResizingWorkspace] = useState(false);
  const exportMenuRef = useRef(null);
  const appShellRef = useRef(null);

  const artifacts = useMemo(
    () => extractArtifactsFromMessages(messages, isChatStreaming),
    [messages, isChatStreaming]
  );

  const activeArtifact = useMemo(() => {
    if (customWorkspaceArtifact && selectedArtifactId === customWorkspaceArtifact.id) {
      return customWorkspaceArtifact;
    }
    if (selectedArtifactId) {
      const exact = artifacts.find((a) => a.id === selectedArtifactId);
      if (exact) return exact;
    }
    return artifacts.length > 0 ? artifacts[artifacts.length - 1] : null;
  }, [artifacts, selectedArtifactId, customWorkspaceArtifact]);

  const handleOpenWorkspace = useCallback(
    (payload) => {
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        setDesktopSidebarOpen(false);
      }
      if (typeof payload === 'string') {
        setCustomWorkspaceArtifact(null);
        setSelectedArtifactId(payload);
        setWorkspaceOpen(true);
        return;
      }
      if (payload?.id) {
        const hasExtracted = artifacts.some((a) => a.id === payload.id);
        if (hasExtracted) {
          setCustomWorkspaceArtifact(null);
        } else {
          setCustomWorkspaceArtifact(payload);
        }
        setSelectedArtifactId(payload.id);
        setWorkspaceOpen(true);
      }
    },
    [artifacts]
  );

  const handleAutoOpenArtifact = useCallback((assistantMsgIndex) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopSidebarOpen(false);
    }
    setCustomWorkspaceArtifact(null);
    setSelectedArtifactId(`art-${assistantMsgIndex}-0`);
    setWorkspaceOpen(true);
  }, []);

  const handleToggleWorkspace = useCallback(() => {
    setWorkspaceOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        setDesktopSidebarOpen(!next);
      }
      return next;
    });
  }, []);

  const handleCloseWorkspace = useCallback(() => {
    setWorkspaceOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopSidebarOpen(true);
    }
  }, []);

  const handleResizerPointerDown = useCallback((e) => {
    e.preventDefault();
    const shell = appShellRef.current;
    if (!shell) return;
    setIsResizingWorkspace(true);
    const onMove = (ev) => {
      const rect = shell.getBoundingClientRect();
      const pct = ((rect.right - ev.clientX) / Math.max(1, rect.width)) * 100;
      setWorkspaceWidthPct(Math.min(62, Math.max(30, Math.round(pct * 10) / 10)));
    };
    const onUp = () => {
      setIsResizingWorkspace(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  const availableModels = useMemo(() => {
    const list = [];
    const providersMap = initialModelsData?.providers || {};
    Object.entries(providersMap).forEach(([prov, entry]) => {
      (entry?.models || []).forEach((m) => {
        if (m?.id) list.push({ provider: prov, model: m.id });
      });
    });
    return list;
  }, [initialModelsData]);

  const activeChatIdRef = useRef(initialActiveChat?.id || null);
  const saveChainRef = useRef(Promise.resolve());
  const profileMenuRef = useRef(null);
  const chatCacheRef = useRef(new Map());

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    function handleOutsideProfile(e) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
        setLanguageMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutsideProfile);
    return () => document.removeEventListener('pointerdown', handleOutsideProfile);
  }, []);

  useEffect(() => {
    function handleSettingsShortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === ',') {
        e.preventDefault();
        setProfileMenuOpen(false);
        setSettingsTab('settings');
        setSettingsOpen(true);
      }
    }
    window.addEventListener('keydown', handleSettingsShortcut);
    return () => window.removeEventListener('keydown', handleSettingsShortcut);
  }, []);

  const handleSelectionChange = useCallback(({ provider, model }) => {
    setSelectedProvider(provider);
    setSelectedModel(model);
  }, []);

  const refreshChatsList = useCallback(async () => {
    try {
      const res = await fetch('/api/chats');
      if (res.ok) {
        const json = await res.json();
        setChats(json.chats || []);
      }
    } catch {
      // Ignore transient list errors
    }
  }, []);

  const refreshMemories = useCallback(async () => {
    try {
      const res = await fetch('/api/memory');
      if (res.ok) {
        const json = await res.json();
        setMemories(json.memories || []);
      }
    } catch {
      // Ignore transient memory refresh errors
    }
  }, []);

  const handlePersistMessages = useCallback(
    (updatedMessages, meta) => {
      saveLocalBackup(activeChatIdRef.current, updatedMessages);

      saveChainRef.current = saveChainRef.current.then(async () => {
        try {
          const currentId = activeChatIdRef.current;
          const url = currentId ? `/api/chats/${encodeURIComponent(currentId)}` : '/api/chats';
          const method = currentId ? 'PUT' : 'POST';

          const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: meta?.provider || selectedProvider,
              model: meta?.model || selectedModel,
              messages: updatedMessages,
            }),
          });

          if (!res.ok) return;
          const { chat } = await res.json();
          if (chat?.id) {
            chatCacheRef.current.set(chat.id, chat);
            activeChatIdRef.current = chat.id;
            setActiveChatId(chat.id);
            setActiveChatPersistence(chat.id);
            saveLocalBackup(chat.id, updatedMessages);

            const summary = {
              id: chat.id,
              title: chat.title,
              provider: chat.provider,
              model: chat.model,
              createdAt: chat.createdAt,
              updatedAt: chat.updatedAt,
              messageCount: chat.messages?.length || updatedMessages.length,
            };

            setChats((prev) => [summary, ...prev.filter((c) => c.id !== chat.id)]);
          }
        } catch (err) {
          console.error('Failed to persist chat to server:', err);
        }
      });

      return saveChainRef.current;
    },
    [selectedProvider, selectedModel]
  );

  const handleNewChat = useCallback(() => {
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setMessages([]);
    setWorkspaceOpen(false);
    setSelectedArtifactId(null);
    setCustomWorkspaceArtifact(null);
    setActiveChatPersistence('new');
    saveLocalBackup(null, []);
    setMobileSidebarOpen(false);
  }, []);

  const handleSelectChat = useCallback(
    async (chatId) => {
      if (!chatId) return;
      setMobileSidebarOpen(false);
      setWorkspaceOpen(false);
      setSelectedArtifactId(null);
      setCustomWorkspaceArtifact(null);
      activeChatIdRef.current = chatId;
      setActiveChatId(chatId);
      setActiveChatPersistence(chatId);

      const cached = chatCacheRef.current.get(chatId);
      if (cached) {
        setMessages(cached.messages || []);
        if (!isMember) {
          if (cached.model) setSelectedModel(cached.model);
          if (cached.provider) setSelectedProvider(cached.provider);
        }
      } else {
        setLoadingChatId(chatId);
      }

      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`);
        if (!res.ok) return;
        const { chat } = await res.json();
        if (chat) {
          chatCacheRef.current.set(chat.id, chat);
          if (activeChatIdRef.current === chat.id) {
            setMessages(chat.messages || []);
            setActiveChatPersistence(chat.id);
            if (!isMember) {
              if (chat.model) setSelectedModel(chat.model);
              if (chat.provider) setSelectedProvider(chat.provider);
            }
          }
        }
      } catch (err) {
        console.error('Failed to load chat:', err);
      } finally {
        setLoadingChatId((prev) => (prev === chatId ? null : prev));
      }
    },
    [isMember]
  );

  const handleDeleteChat = useCallback(async (e, chatId) => {
    e.stopPropagation();
    const prevChats = chats;
    const wasActive = activeChatIdRef.current === chatId;
    const prevMessages = messages;
    const prevCached = chatCacheRef.current.get(chatId);

    // Optimistic immediate removal
    chatCacheRef.current.delete(chatId);
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (wasActive) {
      activeChatIdRef.current = null;
      setActiveChatId(null);
      setMessages([]);
      setActiveChatPersistence(null);
      saveLocalBackup(null, []);
    }

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Delete failed');
      }
    } catch (err) {
      console.error('Failed to delete chat:', err);
      if (prevCached) chatCacheRef.current.set(chatId, prevCached);
      setChats(prevChats);
      if (wasActive) {
        activeChatIdRef.current = chatId;
        setActiveChatId(chatId);
        setMessages(prevMessages);
        setActiveChatPersistence(chatId);
      }
    }
  }, [chats, messages]);

  const handleStartRename = useCallback((e, chat) => {
    e.stopPropagation();
    setEditingChatId(chat.id);
    setEditingTitle(chat.title || '');
  }, []);

  const handleSaveRename = useCallback(
    async (chatId) => {
      const cleaned = editingTitle.trim().slice(0, 80);
      const current = chats.find((c) => c.id === chatId);
      setEditingChatId(null);
      if (!cleaned || !current || cleaned === current.title) {
        return;
      }

      const prevChats = chats;
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, title: cleaned } : c))
      );

      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: cleaned }),
        });
        if (!res.ok) {
          throw new Error('Rename failed');
        }
      } catch (err) {
        console.error('Failed to rename chat:', err);
        setChats(prevChats);
      }
    },
    [chats, editingTitle]
  );

  const handleTogglePin = useCallback(
    async (e, chat) => {
      e.stopPropagation();
      const nextPinned = !chat.isPinned;
      const prevChats = chats;
      const sortChats = (list) =>
        [...list].sort((a, b) => {
          const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
          if (pinDiff !== 0) return pinDiff;
          return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
        });

      setChats((prev) =>
        sortChats(prev.map((c) => (c.id === chat.id ? { ...c, isPinned: nextPinned } : c)))
      );

      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPinned: nextPinned }),
        });
        if (!res.ok) {
          throw new Error('Pin failed');
        }
      } catch (err) {
        console.error('Failed to pin chat:', err);
        setChats(prevChats);
      }
    },
    [chats]
  );

  const handleExportWholeChat = useCallback(
    async (format) => {
      if (!messages.length || exportingChatFmt) return;
      setExportingChatFmt(format);
      try {
        const activeMeta = chats.find((c) => c.id === activeChatId);
        const title = activeMeta?.title || 'Percakapan Anthropic Workspace';
        const transcript = formatChatTranscriptMarkdown(messages, title);
        await downloadDocument({
          filename: `${title}.${format}`,
          format,
          title,
          content: transcript,
        });
        setExportMenuOpen(false);
      } finally {
        setExportingChatFmt('');
      }
    },
    [messages, exportingChatFmt, chats, activeChatId]
  );

  const handleSaveSettings = useCallback(async (nextSettings) => {
    const prevSettings = settings;
    setSettings((prev) => ({ ...prev, ...nextSettings }));
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextSettings),
      });
      if (res.ok) {
        const json = await res.json();
        setSettings(json.settings);
      } else {
        setSettings(prevSettings);
      }
    } catch {
      setSettings(prevSettings);
    }
  }, [settings]);

  const handleAddMemory = useCallback(async (fact) => {
    const tempId = `temp-${Date.now()}`;
    const optimistic = { id: tempId, fact, createdAt: new Date().toISOString() };
    setMemories((prev) => [optimistic, ...prev]);
    try {
      const res = await fetch('/api/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fact }),
      });
      if (res.ok) {
        const json = await res.json();
        setMemories(json.memories || []);
      } else {
        setMemories((prev) => prev.filter((m) => m.id !== tempId));
      }
    } catch {
      setMemories((prev) => prev.filter((m) => m.id !== tempId));
    }
  }, []);

  const handleDeleteMemory = useCallback(async (id) => {
    const prevMemories = memories;
    setMemories((prev) => prev.filter((m) => m.id !== id));
    try {
      const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const json = await res.json();
        setMemories(json.memories || []);
      } else {
        setMemories(prevMemories);
      }
    } catch {
      setMemories(prevMemories);
    }
  }, [memories]);

  const handleClearMemories = useCallback(async () => {
    const prevMemories = memories;
    setMemories([]);
    try {
      const res = await fetch('/api/memory', { method: 'DELETE' });
      if (!res.ok) {
        setMemories(prevMemories);
      }
    } catch {
      setMemories(prevMemories);
    }
  }, [memories]);

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    window.location.reload();
  }, []);

  const filteredChats = chats.filter((c) => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.title || '').toLowerCase().includes(q) ||
      (c.model || '').toLowerCase().includes(q)
    );
  });

  return (
    <div
      ref={appShellRef}
      className={`app-shell ${workspaceOpen && activeArtifact ? 'with-workspace' : ''} ${
        isResizingWorkspace ? 'is-resizing' : ''
      }`}
    >
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <aside
        className={`sidebar-nav ${desktopSidebarOpen ? 'desktop-open' : 'desktop-closed'} ${
          mobileSidebarOpen ? 'mobile-open' : ''
        }`}
        aria-label="Anthropic navigation sidebar"
      >
        <div className="sidebar-brand-row">
          <div className="sidebar-brand">
            <AnthropicLogo size={20} />
            <span className="sidebar-brand-name">Anthropic</span>
          </div>

          <button
            type="button"
            className="icon-ghost-btn sidebar-collapse-desktop"
            onClick={() => setDesktopSidebarOpen(false)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeft size={15} />
          </button>

          <button
            type="button"
            className="icon-ghost-btn sidebar-close-mobile"
            onClick={() => setMobileSidebarOpen(false)}
            title="Close sidebar"
            aria-label="Close sidebar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="sidebar-actions">
          <button
            type="button"
            className="sidebar-new-chat-btn"
            onClick={handleNewChat}
          >
            <Plus size={15} />
            <span>Percakapan Baru</span>
          </button>

          <div className="sidebar-search-box">
            <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Cari riwayat..."
            />
          </div>
        </div>

        <div className="sidebar-section-label">RIWAYAT CHAT</div>

        <div className="sidebar-chat-list">
          {filteredChats.length === 0 ? (
            <div className="history-empty">
              {chats.length === 0
                ? 'Belum ada riwayat chat.'
                : 'Tidak ada chat yang cocok.'}
            </div>
          ) : (
            filteredChats.map((chat) => {
              const isRenaming = editingChatId === chat.id;
              return (
                <div
                  key={chat.id}
                  role="button"
                  tabIndex={0}
                  className={`history-item ${activeChatId === chat.id ? 'active' : ''}`}
                  onClick={() => {
                    if (!isRenaming) handleSelectChat(chat.id);
                  }}
                  onKeyDown={(e) => {
                    if (!isRenaming && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      handleSelectChat(chat.id);
                    }
                  }}
                >
                  <MessageSquare
                    size={13}
                    style={{ color: 'var(--text-secondary)', flexShrink: 0, marginTop: '3px' }}
                  />
                  <div className="history-item-body">
                    {isRenaming ? (
                      <input
                        type="text"
                        className="history-rename-input"
                        value={editingTitle}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveRename(chat.id);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingChatId(null);
                          }
                        }}
                        onBlur={() => handleSaveRename(chat.id)}
                        autoFocus
                        maxLength={80}
                        aria-label="Rename chat title"
                      />
                    ) : (
                      <div className="history-item-title">
                        {loadingChatId === chat.id ? 'Loading...' : chat.title}
                      </div>
                    )}
                    <div className="history-item-meta">
                      <span>
                        {isMember
                          ? MEMBER_MODEL_NAME
                          : formatModelDisplayName(chat.model) || 'Model'}
                      </span>
                      <span>{formatChatTime(chat.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="history-item-actions" onClick={(e) => e.stopPropagation()}>
                    {isRenaming ? (
                      <button
                        type="button"
                        className="history-rename-btn"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSaveRename(chat.id);
                        }}
                        title="Simpan judul"
                        aria-label="Simpan judul"
                      >
                        <Check size={13} />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={`history-pin-btn ${chat.isPinned ? 'pinned' : ''}`}
                          onClick={(e) => handleTogglePin(e, chat)}
                          title={chat.isPinned ? 'Lepas sematan' : 'Sematkan chat di atas'}
                          aria-label={chat.isPinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
                        >
                          <Pin size={12} />
                        </button>
                        <button
                          type="button"
                          className="history-rename-btn"
                          onClick={(e) => handleStartRename(e, chat)}
                          title="Ganti judul chat"
                          aria-label={`Rename ${chat.title}`}
                        >
                          <Pencil size={12} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="history-delete-btn"
                      onClick={(e) => handleDeleteChat(e, chat.id)}
                      title="Delete chat"
                      aria-label={`Delete ${chat.title}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="sidebar-quota-widget">
          {quota && !quota.unlimited ? (
            <>
              <div className="sidebar-quota-row">
                <span className="sidebar-quota-label">Jatah Harian</span>
                <span className="sidebar-quota-val">
                  {quota.used} / {quota.limit} req
                </span>
              </div>
              <div className="sidebar-quota-bar">
                <div
                  className="sidebar-quota-fill"
                  style={{
                    width: `${Math.min(100, Math.round((quota.used / Math.max(1, quota.limit)) * 100))}%`,
                  }}
                />
              </div>
              <div className="sidebar-quota-sub">
                <span>Sisa {quota.remaining} prompt</span>
                <span>Reset 00:00 WIB</span>
              </div>
            </>
          ) : (
            <div className="sidebar-quota-row">
              <span className="sidebar-quota-label">Mode Admin</span>
              <span className="sidebar-quota-val">Unlimited</span>
            </div>
          )}
        </div>

        <div className="sidebar-footer" ref={profileMenuRef}>
          {profileMenuOpen && (
            <div className="profile-menu-popover" role="menu">
              <div className="profile-menu-header">
                {authInfo?.userName || 'Workspace'}
                {authInfo?.expiresAt
                  ? ` · Exp ${new Date(authInfo.expiresAt).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                    })}`
                  : ''}
              </div>
              {quota && !quota.unlimited && (
                <div className="profile-quota-line">
                  Kuota hari ini: <strong>{quota.remaining}</strong> / {quota.limit} prompt
                </div>
              )}

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setLanguageMenuOpen(false);
                  refreshMemories();
                  setSettingsTab('settings');
                  setSettingsOpen(true);
                }}
              >
                <span className="plus-menu-left">
                  <Settings size={15} />
                  <span>Settings</span>
                </span>
                <span className="plus-menu-shortcut">Ctrl+Shift+,</span>
              </button>

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => setLanguageMenuOpen((prev) => !prev)}
              >
                <span className="plus-menu-left">
                  <Globe size={15} />
                  <span>Language</span>
                </span>
                <span className="profile-lang-badge">
                  {(settings.language || 'auto').toUpperCase()}
                </span>
              </button>

              {languageMenuOpen && (
                <div className="profile-lang-pills">
                  {[
                    { id: 'auto', label: 'Auto' },
                    { id: 'id', label: 'Indonesia' },
                    { id: 'en', label: 'English' },
                  ].map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      className={`profile-lang-btn ${
                        (settings.language || 'auto') === lang.id ? 'active' : ''
                      }`}
                      onClick={() => {
                        handleSaveSettings({ language: lang.id });
                        setLanguageMenuOpen(false);
                      }}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="profile-theme-row">
                <span className="profile-theme-label">
                  {theme === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
                  <span>Tema</span>
                </span>
                <div className="profile-theme-pills">
                  <button
                    type="button"
                    className={`profile-lang-btn ${theme === 'light' ? 'active' : ''}`}
                    onClick={() => setTheme('light')}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    className={`profile-lang-btn ${theme === 'dark' ? 'active' : ''}`}
                    onClick={() => setTheme('dark')}
                  >
                    Dark
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setLanguageMenuOpen(false);
                  setSettingsTab('help');
                  setSettingsOpen(true);
                }}
              >
                <span className="plus-menu-left">
                  <HelpCircle size={15} />
                  <span>Get help</span>
                </span>
              </button>

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setLanguageMenuOpen(false);
                  refreshMemories();
                  setSettingsTab('memory');
                  setSettingsOpen(true);
                }}
              >
                <span className="plus-menu-left">
                  <Brain size={15} />
                  <span>Memory ({memories.length})</span>
                </span>
                <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
              </button>

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setLanguageMenuOpen(false);
                  setSettingsTab('cache');
                  setSettingsOpen(true);
                }}
              >
                <span className="plus-menu-left">
                  <HardDrive size={15} />
                  <span>Cache Storage</span>
                </span>
                <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
              </button>

              {initialConfig?.adminContactUrl && (
                <a
                  href={initialConfig.adminContactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="plus-menu-item"
                  onClick={() => setProfileMenuOpen(false)}
                >
                  <span className="plus-menu-left">
                    <ExternalLink size={15} />
                    <span>{initialConfig.adminContactLabel || 'Hubungi Admin'}</span>
                  </span>
                </a>
              )}

              {authInfo?.role === 'admin' && (
                <>
                  <div className="plus-menu-divider" />
                  <Link
                    href="/admin"
                    className="plus-menu-item"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    <span className="plus-menu-left">
                      <Shield size={15} style={{ color: 'var(--accent-coral)' }} />
                      <span>Admin Panel</span>
                    </span>
                    <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
                  </Link>
                </>
              )}

              <div className="plus-menu-divider" />

              <button
                type="button"
                className="plus-menu-item"
                onClick={() => {
                  setProfileMenuOpen(false);
                  handleLogout();
                }}
              >
                <span className="plus-menu-left">
                  <LogOut size={15} />
                  <span>Log out</span>
                </span>
              </button>
            </div>
          )}

          <button
            type="button"
            className={`profile-trigger-btn ${profileMenuOpen ? 'active' : ''}`}
            onClick={() => {
              setProfileMenuOpen((prev) => !prev);
              setLanguageMenuOpen(false);
            }}
            aria-expanded={profileMenuOpen}
            aria-label="Open profile menu"
          >
            <span className="sidebar-user-avatar">
              {(authInfo?.userName || 'W').slice(0, 1).toUpperCase()}
            </span>
            <span className="profile-trigger-meta">
              <span className="sidebar-user-name">
                {authInfo?.userName || 'Workspace'}
              </span>
              <span className="profile-plan-tag">
                {authInfo?.role === 'admin'
                  ? '· Admin'
                  : quota && !quota.unlimited
                    ? `· ${quota.remaining}/${quota.limit}`
                    : authInfo?.authRequired
                      ? '· Member'
                      : '· Free'}
              </span>
            </span>
            <ChevronDown size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          </button>

          <button
            type="button"
            className="icon-ghost-btn"
            onClick={() => {
              refreshMemories();
              setSettingsTab('settings');
              setSettingsOpen(true);
            }}
            title="AI Settings & Memory"
            aria-label="AI Settings and Memory"
          >
            <Monitor size={14} />
          </button>
        </div>
      </aside>

      <div className="workspace-main">
        <header className={`top-bar ${messages.length > 0 ? 'with-border' : ''}`}>
          <div className="top-bar-left">
            {!desktopSidebarOpen && (
              <button
                type="button"
                className="icon-ghost-btn sidebar-open-desktop"
                onClick={() => {
                  setDesktopSidebarOpen(true);
                  refreshChatsList();
                }}
                title="Buka sidebar"
                aria-label="Open sidebar"
              >
                <PanelLeft size={15} />
              </button>
            )}

            <button
              type="button"
              className="icon-ghost-btn sidebar-open-mobile"
              onClick={() => {
                setMobileSidebarOpen(true);
                refreshChatsList();
              }}
              title="Buka sidebar"
              aria-label="Open sidebar"
            >
              <PanelLeft size={16} />
            </button>

            <ModelSelector
              initialData={initialModelsData}
              selectedProvider={selectedProvider}
              selectedModel={selectedModel}
              onSelectionChange={handleSelectionChange}
              isMember={isMember}
            />
          </div>

          <div className="top-bar-right">
            {artifacts.length > 0 && (
              <button
                type="button"
                className={`workspace-toggle-btn ${workspaceOpen ? 'active' : ''}`}
                onClick={handleToggleWorkspace}
                title={workspaceOpen ? 'Tutup Ruang Kerja' : 'Buka Ruang Kerja di sebelah kanan'}
              >
                <PanelRightOpen size={14} />
                <span className="workspace-toggle-label">Ruang Kerja</span>
                <span className="workspace-toggle-count">{artifacts.length}</span>
              </button>
            )}

            {messages.length > 0 && (
              <div className="top-export-wrap" ref={exportMenuRef}>
                <button
                  type="button"
                  className="icon-ghost-btn"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  title="Export seluruh percakapan"
                  aria-label="Export chat"
                >
                  <Download size={15} />
                </button>
                {exportMenuOpen && (
                  <div className="plus-menu-popover top-export-popover" role="menu">
                    <div className="template-popover-header">Export Percakapan</div>
                    {[
                      { id: 'pdf', label: 'Export PDF (.pdf)' },
                      { id: 'docx', label: 'Export Word (.docx)' },
                      { id: 'md', label: 'Export Markdown (.md)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className="plus-menu-item"
                        disabled={Boolean(exportingChatFmt)}
                        onClick={() => handleExportWholeChat(opt.id)}
                      >
                        <span>
                          {exportingChatFmt === opt.id ? 'Memproses...' : opt.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="top-session-btn"
              onClick={handleNewChat}
              disabled={messages.length === 0 && !activeChatId}
              title="Sesi Baru"
            >
              <Plus size={14} />
              <span className="new-chat-label">Sesi Baru</span>
            </button>

            {quota && !quota.unlimited ? (
              <div className="top-quota-badge" title="Sisa kuota prompt hari ini">
                <span>Sisa:</span>
                <strong>{quota.remaining} req</strong>
              </div>
            ) : (
              <div className="top-quota-badge" title="Mode Admin Unlimited">
                <strong>Admin · ∞</strong>
              </div>
            )}

            <ThemeToggleButton />

            <button
              type="button"
              className="icon-ghost-btn"
              onClick={() => {
                refreshMemories();
                setSettingsOpen(true);
              }}
              title="Pengaturan AI & Memory"
              aria-label="AI Settings and Memory"
            >
              <SlidersHorizontal size={15} />
            </button>
          </div>
        </header>

        {initialConfig?.broadcastActive &&
          initialConfig?.broadcastMessage &&
          !broadcastDismissed && (
            <div
              className={`broadcast-banner ${initialConfig.broadcastType === 'warning' ? 'warning' : 'info'}`}
              role="status"
            >
              <div className="expiry-warning-text">
                <Megaphone size={14} style={{ flexShrink: 0 }} />
                <span>{initialConfig.broadcastMessage}</span>
              </div>
              <button
                type="button"
                className="icon-ghost-btn"
                onClick={() => setBroadcastDismissed(true)}
                aria-label="Tutup pengumuman"
              >
                <X size={13} />
              </button>
            </div>
          )}

        {(() => {
          if (
            expiryBannerDismissed ||
            authInfo?.role !== 'user' ||
            !authInfo?.expiresAt
          ) {
            return null;
          }
          const expMs = new Date(authInfo.expiresAt).getTime();
          if (Number.isNaN(expMs)) return null;
          const remainingDays = Math.ceil((expMs - mountNowMs) / (24 * 60 * 60 * 1000));
          if (remainingDays < 0 || remainingDays > 3) return null;
          const expLabel = new Date(expMs).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          });
          return (
            <div className="expiry-warning-banner" role="status">
              <div className="expiry-warning-text">
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>
                  Masa sewa akun Anda berakhir{' '}
                  <strong>
                    {remainingDays === 0 ? 'hari ini' : `dalam ${remainingDays} hari`}
                  </strong>{' '}
                  ({expLabel}).{' '}
                  {initialConfig?.adminContactUrl ? (
                    <a
                      href={initialConfig.adminContactUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="expiry-contact-link"
                    >
                      {initialConfig.adminContactLabel || 'Perpanjang Sekarang'} →
                    </a>
                  ) : (
                    'Hubungi admin untuk perpanjangan.'
                  )}
                </span>
              </div>
              <button
                type="button"
                className="icon-ghost-btn"
                onClick={() => setExpiryBannerDismissed(true)}
                aria-label="Tutup peringatan masa sewa"
              >
                <X size={13} />
              </button>
            </div>
          );
        })()}

        <SettingsModal
          key={`${settingsOpen ? 'open' : 'closed'}-${settingsTab}`}
          isOpen={settingsOpen}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          onSaveSettings={handleSaveSettings}
          memories={memories}
          onAddMemory={handleAddMemory}
          onDeleteMemory={handleDeleteMemory}
          onClearMemories={handleClearMemories}
          authInfo={authInfo}
          onLogout={handleLogout}
        />

        <main className="main-stage">
          <ChatBox
            provider={selectedProvider}
            model={selectedModel}
            isMember={isMember}
            availableModels={isMember ? [] : availableModels}
            messages={messages}
            onMessagesChange={setMessages}
            onPersistMessages={handlePersistMessages}
            onNewChat={handleNewChat}
            onMemoryUpdated={refreshMemories}
            onQuotaUpdated={setQuota}
            onSwitchModel={handleSelectionChange}
            settings={settings}
            onUpdateSettings={handleSaveSettings}
            onOpenWorkspace={handleOpenWorkspace}
            onAutoOpenArtifact={handleAutoOpenArtifact}
            onStreamingChange={setIsChatStreaming}
            activeArtifactId={workspaceOpen ? activeArtifact?.id || null : null}
            authInfo={authInfo}
            onOpenSettings={() => {
              refreshMemories();
              setSettingsTab('settings');
              setSettingsOpen(true);
            }}
          />
        </main>
      </div>

      {activeArtifact && (
        <>
          <div
            className={`workspace-resizer ${workspaceOpen ? 'open' : 'closed'}`}
            onPointerDown={handleResizerPointerDown}
            role="separator"
            aria-orientation="vertical"
            aria-label="Ubah lebar Ruang Kerja"
            aria-hidden={!workspaceOpen}
          />
          <ArtifactWorkspace
            isOpen={workspaceOpen}
            artifacts={artifacts}
            activeArtifact={activeArtifact}
            onSelectArtifact={(id) => {
              setCustomWorkspaceArtifact(null);
              setSelectedArtifactId(id);
            }}
            onClose={handleCloseWorkspace}
            renderMarkdownPreview={(docContent, docKey) =>
              renderMarkdownBlocks(docContent, `${docKey}-ws`)
            }
            widthPercent={workspaceWidthPct}
          />
        </>
      )}
    </div>
  );
}
