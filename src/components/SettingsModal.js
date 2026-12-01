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
} from 'lucide-react';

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
      setSaveMessage('Saved');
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
        aria-label="Settings and Memory"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-tabs">
            <button
              type="button"
              className={`modal-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <SlidersHorizontal size={14} />
              <span>Preferences</span>
            </button>
            <button
              type="button"
              className={`modal-tab-btn ${activeTab === 'memory' ? 'active' : ''}`}
              onClick={() => setActiveTab('memory')}
            >
              <Brain size={14} />
              <span>Memory ({memories.length})</span>
            </button>
            <button
              type="button"
              className={`modal-tab-btn ${activeTab === 'help' ? 'active' : ''}`}
              onClick={() => setActiveTab('help')}
            >
              <HelpCircle size={14} />
              <span>Help</span>
            </button>
          </div>
          <button
            type="button"
            className="icon-ghost-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={15} />
          </button>
        </div>

        {activeTab === 'settings' ? (
          <form className="modal-body" onSubmit={handleSave}>
            <div className="setting-group">
              <label className="setting-label" htmlFor="setting-language">
                Response Language
              </label>
              <select
                id="setting-language"
                className="setting-select"
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value })}
              >
                <option value="auto">Auto (match prompt)</option>
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="setting-toggles">
              <label className="setting-toggle-row">
                <div>
                  <div className="setting-toggle-title">Long-Term Cross-Chat Memory</div>
                  <div className="setting-toggle-desc">
                    Remember key facts and preferences across conversations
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
              <ShieldCheck size={14} style={{ color: 'var(--success-color)', flexShrink: 0 }} />
              <span>
                {authInfo?.authRequired
                  ? `Signed in as ${authInfo.userName || authInfo.userId}`
                  : 'Active workspace session'}
              </span>
              {authInfo?.authRequired && (
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={onLogout}
                  style={{ marginLeft: 'auto' }}
                >
                  <LogOut size={12} />
                  <span>Logout</span>
                </button>
              )}
            </div>

            <div className="modal-footer">
              <span className="save-status-text">{saveMessage}</span>
              <button type="submit" className="primary-box-btn" disabled={saving}>
                {saving ? 'Saving...' : 'Save Preferences'}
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
                placeholder="Add a fact to remember across all chats..."
              />
              <button
                type="submit"
                className="primary-box-btn"
                disabled={!newFact.trim() || addingFact}
              >
                <Plus size={14} />
                <span>Add</span>
              </button>
            </form>

            <div className="memory-list">
              {memories.length === 0 ? (
                <div className="history-empty">
                  No long-term memories yet. Add facts above or ask the AI to remember something.
                </div>
              ) : (
                memories.map((mem) => (
                  <div key={mem.id} className="memory-item">
                    <span className="memory-fact">{mem.fact}</span>
                    <button
                      type="button"
                      className="history-delete-btn"
                      onClick={() => onDeleteMemory(mem.id)}
                      title="Delete memory"
                      aria-label="Delete memory"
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
                  Injected automatically when Memory is enabled
                </span>
                <button
                  type="button"
                  className="msg-action-btn"
                  onClick={onClearMemories}
                >
                  Clear all
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="modal-body">
            <div className="help-card">
              <div className="help-card-title">Keyboard Shortcuts</div>
              <div className="help-row">
                <span>Upload or add files</span>
                <code>Ctrl+U</code>
              </div>
              <div className="help-row">
                <span>Open Preferences</span>
                <code>Ctrl+Shift+,</code>
              </div>
              <div className="help-row">
                <span>Send message / New line</span>
                <code>Enter / Shift+Enter</code>
              </div>
            </div>

            <div className="help-card">
              <div className="help-card-title">Active Capabilities</div>
              <div className="help-desc">
                Supports multi-model switching, image/PDF/code uploads (max 3 files, 4 MB each), saved chat history, cross-chat memory, web search, and formatted Markdown code blocks.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
