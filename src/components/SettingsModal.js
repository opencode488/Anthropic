'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { useThemeMode } from '@/lib/theme';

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
                Mendukung ganti model AI &amp; level reasoning, unggah gambar/PDF/kode (maks 3 file, 4 MB), live preview web HTML/SVG, ekspor dokumen PDF/Word/CSV, riwayat chat permanen, dan memory lintas chat.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
