'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Plus,
  Trash2,
  Brain,
  SlidersHorizontal,
  ShieldCheck,
  LogOut,
  HelpCircle,
  Sun,
  Moon,
  HardDrive,
  Download,
  FileText,
  FileCode,
  Globe,
  Image as ImageIcon,
} from 'lucide-react';
import { useThemeMode } from '@/lib/theme';
import {
  listCacheItems,
  deleteCacheItem,
  clearUserCache,
  formatStorageSize,
  getCacheAutoSaveEnabled,
  setCacheAutoSaveEnabled,
} from '@/lib/cacheStorage';

export default function SettingsModal({
  isOpen,
  initialTab = 'settings',
  onClose,
  settings,
  onSaveSettings,
  memories,
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
  authInfo,
  onLogout,
}) {
  const { theme, setTheme } = useThemeMode();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [draft, setDraft] = useState({
    language: settings?.language || 'auto',
    memoryEnabled: settings?.memoryEnabled ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [newFact, setNewFact] = useState('');
  const [addingFact, setAddingFact] = useState(false);
  const [cacheItems, setCacheItems] = useState([]);
  const [cacheUsedBytes, setCacheUsedBytes] = useState(0);
  const [cacheLoading, setCacheLoading] = useState(false);
  const [cacheFilter, setCacheFilter] = useState('all');
  const [autoSaveCache, setAutoSaveCache] = useState(() =>
    getCacheAutoSaveEnabled(authInfo?.userId || 'default')
  );

  const storageLimitMb =
    authInfo?.role === 'admin'
      ? Number(authInfo?.storageLimitMb) || 2048
      : Number(authInfo?.storageLimitMb) || 100;
  const storageLimitBytes = storageLimitMb * 1024 * 1024;

  const refreshCache = useCallback(async () => {
    const res = await listCacheItems(authInfo?.userId || 'default');
    setCacheItems(res.items || []);
    setCacheUsedBytes(res.usedBytes || 0);
    setCacheLoading(false);
  }, [authInfo?.userId]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'cache') return undefined;
    let cancelled = false;
    listCacheItems(authInfo?.userId || 'default').then((res) => {
      if (!cancelled) {
        setCacheItems(res.items || []);
        setCacheUsedBytes(res.usedBytes || 0);
        setCacheLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, authInfo?.userId]);

  if (!isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage('');
    try {
      await onSaveSettings(draft);
      setSaveMessage('Tersimpan');
      setTimeout(() => setSaveMessage(''), 1500);
    } finally {
      setSaving(false);
    }
  };

  const handleAddFact = async (e) => {
    e.preventDefault();
    if (!newFact.trim() || addingFact) return;
    setAddingFact(true);
    try {
      await onAddMemory(newFact.trim());
      setNewFact('');
    } finally {
      setAddingFact(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan dan Memory"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              className={`modal-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <SlidersHorizontal size={14} />
              <span>Pengaturan</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'memory'}
              className={`modal-tab-btn ${activeTab === 'memory' ? 'active' : ''}`}
              onClick={() => setActiveTab('memory')}
            >
              <Brain size={14} />
              <span>Memory ({memories.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cache'}
              className={`modal-tab-btn ${activeTab === 'cache' ? 'active' : ''}`}
              onClick={() => setActiveTab('cache')}
            >
              <HardDrive size={14} />
              <span>Cache Storage</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'help'}
              className={`modal-tab-btn ${activeTab === 'help' ? 'active' : ''}`}
              onClick={() => setActiveTab('help')}
            >
              <HelpCircle size={14} />
              <span>Bantuan</span>
            </button>
          </div>
          <button
            type="button"
            className="icon-ghost-btn modal-close-btn"
            onClick={onClose}
            aria-label="Tutup pengaturan"
          >
            <X size={16} />
          </button>
        </div>

        {activeTab === 'settings' ? (
          <form className="modal-body" onSubmit={handleSave}>
            <div className="setting-group">
              <span className="setting-label">Tampilan / Tema</span>
              <div className="theme-mode-grid" role="group" aria-label="Pilih tema tampilan">
                <button
                  type="button"
                  className={`theme-mode-btn ${theme === 'light' ? 'active' : ''}`}
                  onClick={() => setTheme('light')}
                >
                  <Sun size={15} />
                  <span>Light Mode</span>
                </button>
                <button
                  type="button"
                  className={`theme-mode-btn ${theme === 'dark' ? 'active' : ''}`}
                  onClick={() => setTheme('dark')}
                >
                  <Moon size={15} />
                  <span>Dark Mode</span>
                </button>
              </div>
            </div>

            <div className="setting-group">
              <label className="setting-label" htmlFor="setting-language">
                Bahasa Respons AI
              </label>
              <select
                id="setting-language"
                className="setting-select"
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value })}
              >
                <option value="auto">Otomatis (sesuai bahasa prompt)</option>
                <option value="id">Bahasa Indonesia</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="setting-toggles">
              <label className="setting-toggle-row">
                <div className="setting-toggle-copy">
                  <div className="setting-toggle-title">Memory Jangka Panjang</div>
                  <div className="setting-toggle-desc">
                    Ingat preferensi dan fakta penting lintas percakapan
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.memoryEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, memoryEnabled: e.target.checked })
                  }
                />
              </label>
            </div>

            <div className="security-status-box">
              <div className="security-status-left">
                <ShieldCheck size={15} style={{ color: 'var(--success-color)', flexShrink: 0 }} />
                <span>
                  {authInfo?.authRequired
                    ? `Masuk sebagai ${authInfo.userName || authInfo.userId}`
                    : 'Sesi workspace aktif'}
                </span>
              </div>
              {authInfo?.authRequired && (
                <button
                  type="button"
                  className="msg-action-btn security-logout-btn"
                  onClick={onLogout}
                >
                  <LogOut size={13} />
                  <span>Keluar</span>
                </button>
              )}
            </div>

            <div className="modal-footer">
              <span className="save-status-text">{saveMessage}</span>
              <button type="submit" className="primary-box-btn modal-save-btn" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        ) : activeTab === 'memory' ? (
          <div className="modal-body">
            <form className="memory-add-row" onSubmit={handleAddFact}>
              <input
                type="text"
                className="memory-input"
                value={newFact}
                onChange={(e) => setNewFact(e.target.value)}
                placeholder="Tambah catatan yang ingin diingat AI..."
              />
              <button
                type="submit"
                className="primary-box-btn memory-add-btn"
                disabled={!newFact.trim() || addingFact}
              >
                <Plus size={14} />
                <span>Tambah</span>
              </button>
            </form>

            <div className="memory-list">
              {memories.length === 0 ? (
                <div className="history-empty">
                  Belum ada memory tersimpan. Tambahkan di atas atau minta AI mengingat sesuatu.
                </div>
              ) : (
                memories.map((mem) => (
                  <div key={mem.id} className="memory-item">
                    <span className="memory-fact">{mem.fact}</span>
                    <button
                      type="button"
                      className="history-delete-btn"
                      onClick={() => onDeleteMemory(mem.id)}
                      title="Hapus memory"
                      aria-label="Hapus memory"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {memories.length > 0 && (
              <div className="modal-footer">
                <span className="save-status-text">
                  Otomatis dipakai saat Memory aktif
                </span>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={onClearMemories}
                >
                  Hapus semua
                </button>
              </div>
            )}
          </div>
        ) : activeTab === 'cache' ? (
          <div className="modal-body">
            {(() => {
              const pct = Math.min(
                100,
                Math.round((cacheUsedBytes / Math.max(1, storageLimitBytes)) * 100)
              );
              const filteredCache = cacheItems.filter((item) => {
                if (cacheFilter === 'upload') return item.category === 'upload';
                if (cacheFilter === 'design') return item.category !== 'upload';
                return true;
              });

              const handleDownloadCached = (item) => {
                if (item.dataUrl) {
                  const a = document.createElement('a');
                  a.href = item.dataUrl;
                  a.download = item.name || 'cached-file';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  return;
                }
                if (item.textContent) {
                  const ext =
                    item.kind === 'web'
                      ? item.subtitle?.toLowerCase() === 'svg'
                        ? 'svg'
                        : 'html'
                      : 'txt';
                  const filename = item.name?.includes('.')
                    ? item.name
                    : `${item.name || 'design'}.${ext}`;
                  const blob = new Blob([item.textContent], {
                    type: 'text/plain;charset=utf-8',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = filename;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }
              };

              return (
                <>
                  <div className="cache-quota-card">
                    <div className="cache-quota-head">
                      <span className="cache-quota-title">
                        Kapasitas Cache Storage ({cacheItems.length} item)
                      </span>
                      <span className="cache-quota-val">
                        {formatStorageSize(cacheUsedBytes)} /{' '}
                        {authInfo?.role === 'admin' && storageLimitMb >= 2048
                          ? 'Unlimited (Admin)'
                          : `${storageLimitMb} MB`}
                      </span>
                    </div>
                    <div className="sidebar-quota-bar" style={{ height: '7px' }}>
                      <div
                        className="sidebar-quota-fill"
                        style={{
                          width: `${pct}%`,
                          background: pct > 85 ? 'var(--error-color)' : 'var(--accent-coral)',
                        }}
                      />
                    </div>
                    <div className="cache-quota-sub">
                      <span>Terpakai {pct}% dari alokasi memori</span>
                      <span>File lama otomatis digeser jika penuh</span>
                    </div>
                  </div>

                  <label className="setting-toggle-row">
                    <div className="setting-toggle-copy">
                      <div className="setting-toggle-title">
                        Auto-Simpan Desain &amp; File Upload
                      </div>
                      <div className="setting-toggle-desc">
                        Otomatis simpan foto/file yang diunggah serta hasil desain website, dokumen, dan grafik ke Cache Storage
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoSaveCache}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAutoSaveCache(checked);
                        setCacheAutoSaveEnabled(authInfo?.userId || 'default', checked);
                      }}
                    />
                  </label>

                  <div className="cache-filter-row">
                    {[
                      { id: 'all', label: `Semua (${cacheItems.length})` },
                      {
                        id: 'design',
                        label: `Desain & Hasil (${cacheItems.filter((i) => i.category !== 'upload').length})`,
                      },
                      {
                        id: 'upload',
                        label: `File Upload (${cacheItems.filter((i) => i.category === 'upload').length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`admin-filter-pill ${cacheFilter === tab.id ? 'active' : ''}`}
                        onClick={() => setCacheFilter(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="cache-item-list">
                    {cacheLoading ? (
                      <div className="history-empty">Memuat Cache Storage...</div>
                    ) : filteredCache.length === 0 ? (
                      <div className="history-empty">
                        Belum ada file atau desain di Cache Storage. Upload foto/dokumen atau buat desain untuk menyimpannya otomatis.
                      </div>
                    ) : (
                      filteredCache.map((item) => {
                        const Icon =
                          item.kind === 'image'
                            ? ImageIcon
                            : item.kind === 'web'
                              ? Globe
                              : item.kind === 'code'
                                ? FileCode
                                : FileText;
                        return (
                          <div key={item.id} className="cache-item-row">
                            <div className="cache-item-left">
                              {item.kind === 'image' && item.dataUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.dataUrl}
                                  alt={item.name}
                                  className="cache-item-thumb"
                                />
                              ) : (
                                <div className="cache-item-icon">
                                  <Icon size={16} />
                                </div>
                              )}
                              <div className="cache-item-info">
                                <div className="cache-item-name">{item.name}</div>
                                <div className="cache-item-meta">
                                  <span className="doc-card-badge">
                                    {item.category === 'upload' ? 'UPLOAD' : 'DESAIN'}
                                  </span>
                                  <span>{item.subtitle || item.kind}</span>
                                  <span>{formatStorageSize(item.size)}</span>
                                </div>
                              </div>
                            </div>
                            <div className="cache-item-actions">
                              <button
                                type="button"
                                className="history-rename-btn"
                                onClick={() => handleDownloadCached(item)}
                                title="Download file dari cache"
                                aria-label={`Download ${item.name}`}
                              >
                                <Download size={13} />
                              </button>
                              <button
                                type="button"
                                className="history-delete-btn"
                                onClick={async () => {
                                  await deleteCacheItem(item.id);
                                  refreshCache();
                                }}
                                title="Hapus dari cache"
                                aria-label={`Hapus ${item.name}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {cacheItems.length > 0 && (
                    <div className="modal-footer">
                      <span className="save-status-text">
                        Tersimpan lokal di browser untuk akun ini
                      </span>
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={async () => {
                          await clearUserCache(authInfo?.userId || 'default');
                          refreshCache();
                        }}
                      >
                        Bersihkan Semua Cache
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        ) : (
          <div className="modal-body">
            <div className="help-card">
              <div className="help-card-title">Pintasan Keyboard</div>
              <div className="help-row">
                <span>Unggah atau pilih file</span>
                <code>Ctrl+U</code>
              </div>
              <div className="help-row">
                <span>Buka Pengaturan</span>
                <code>Ctrl+Shift+,</code>
              </div>
              <div className="help-row">
                <span>Kirim pesan / Baris baru</span>
                <code>Enter / Shift+Enter</code>
              </div>
            </div>

            <div className="help-card">
              <div className="help-card-title">Fitur Aktif</div>
              <div className="help-desc">
                Mendukung ganti model AI &amp; level reasoning, unggah gambar/PDF/Word/Excel (maks 5 file, 25 MB), Ruang Kerja split-screen, ekspor dokumen PDF/Word/Excel, Cache Storage otomatis, riwayat chat permanen, dan memory lintas chat.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
