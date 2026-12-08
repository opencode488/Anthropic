'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  X,
  Upload,
  Image as ImageIcon,
  FileText,
  FileCode,
  CornerDownLeft,
} from 'lucide-react';
import { listCacheItems } from '@/lib/cacheStorage';

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'images', label: 'Images' },
  { id: 'docs', label: 'Docs' },
  { id: 'code', label: 'Code' },
];

const CODE_EXTENSIONS = new Set([
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'py', 'html', 'htm', 'css', 'scss',
  'json', 'yaml', 'yml', 'xml', 'sql', 'sh', 'bash', 'java', 'go', 'rs', 'c', 'cpp', 'php', 'rb',
]);

function matchesFilter(file, filter) {
  if (filter === 'all') return true;
  if (filter === 'images') return file.kind === 'image';
  const ext = file.name?.split('.').pop()?.toLowerCase() || '';
  if (filter === 'code') return file.kind === 'text' && CODE_EXTENSIONS.has(ext);
  if (filter === 'docs') return file.kind === 'pdf' || (file.kind === 'text' && !CODE_EXTENSIONS.has(ext));
  return true;
}

function formatFileTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/**
 * Command-palette style modal for uploading from computer/phone or reusing recent files.
 */
export default function UploadModal({
  isOpen,
  onClose,
  onTriggerDeviceUpload,
  onSelectRecentFile,
  onDropFiles,
  userId = 'default',
}) {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [recentFiles, setRecentFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    async function loadRecentFiles() {
      setLoading(true);
      try {
        const [serverFiles, cacheRes] = await Promise.all([
          fetch('/api/files')
            .then((r) => (r.ok ? r.json() : { files: [] }))
            .then((j) => j.files || [])
            .catch(() => []),
          listCacheItems(userId).catch(() => ({ items: [] })),
        ]);

        const cachedUploadable = (cacheRes.items || [])
          .filter((it) => ['image', 'pdf', 'text'].includes(it.kind))
          .map((it) => ({
            id: it.id,
            kind: it.kind,
            name: it.name,
            size: it.size || 0,
            chatTitle: 'Cache Storage',
            updatedAt: it.updatedAt ? new Date(it.updatedAt).toISOString() : '',
            ...(it.dataUrl ? { dataUrl: it.dataUrl } : {}),
            ...(it.textContent ? { textContent: it.textContent } : {}),
          }));

        const seen = new Set();
        const merged = [];
        for (const item of [...cachedUploadable, ...serverFiles]) {
          const key = `${item.name}:${item.size || 0}`;
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(item);
        }

        if (!cancelled) {
          setRecentFiles(merged);
        }
      } catch {
        // Ignore transient fetch errors
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadRecentFiles();
    return () => {
      cancelled = true;
    };
  }, [isOpen, userId]);

  const filteredFiles = recentFiles.filter((file) => {
    if (!matchesFilter(file, activeFilter)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (file.name || '').toLowerCase().includes(q) ||
      (file.chatTitle || '').toLowerCase().includes(q)
    );
  });

  const totalItems = 1 + filteredFiles.length;
  const safeHighlight = Math.min(highlightedIndex, Math.max(0, totalItems - 1));

  const activateIndex = useCallback(
    (idx) => {
      if (idx === 0) {
        onTriggerDeviceUpload();
        return;
      }
      const chosen = filteredFiles[idx - 1];
      if (chosen) {
        onSelectRecentFile(chosen);
      }
    },
    [filteredFiles, onTriggerDeviceUpload, onSelectRecentFile]
  );

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % totalItems);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        activateIndex(safeHighlight);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, totalItems, safeHighlight, activateIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`upload-modal-panel ${isDragging ? 'drag-over' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Upload or add files"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer?.files?.length) {
            await onDropFiles(e.dataTransfer.files);
          }
        }}
      >
        <div className="upload-modal-top">
          <div className="upload-search-row">
            <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setHighlightedIndex(0);
              }}
              placeholder="Search uploaded files..."
              className="upload-search-input"
            />
            <button
              type="button"
              className="icon-ghost-btn"
              onClick={onClose}
              aria-label="Close upload dialog"
            >
              <X size={15} />
            </button>
          </div>

          <div className="upload-filter-row">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`upload-filter-btn ${activeFilter === tab.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveFilter(tab.id);
                  setHighlightedIndex(0);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="upload-modal-body">
          <div className="upload-section-label">Actions</div>
          <button
            type="button"
            className={`upload-action-row ${safeHighlight === 0 ? 'active' : ''}`}
            onMouseEnter={() => setHighlightedIndex(0)}
            onClick={onTriggerDeviceUpload}
          >
            <div className="upload-action-left">
              <Upload size={15} style={{ color: 'var(--text-primary)', flexShrink: 0 }} />
              <span>Upload from computer</span>
            </div>
            <CornerDownLeft size={13} style={{ color: 'var(--text-muted)' }} />
          </button>

          <div className="upload-section-label" style={{ marginTop: '10px' }}>
            Recent Files
          </div>

          {loading ? (
            <div className="upload-empty-note">Loading recent files...</div>
          ) : filteredFiles.length === 0 ? (
            <div className="upload-empty-note">
              No recent files yet. Click &quot;Upload from computer&quot; or drop files here.
            </div>
          ) : (
            <div className="upload-recent-list">
              {filteredFiles.map((file, idx) => {
                const rowIdx = idx + 1;
                const ext = file.name?.split('.').pop()?.toLowerCase() || '';
                const Icon =
                  file.kind === 'image'
                    ? ImageIcon
                    : CODE_EXTENSIONS.has(ext)
                      ? FileCode
                      : FileText;
                const kindLabel =
                  file.kind === 'image'
                    ? 'Image'
                    : file.kind === 'pdf'
                      ? 'PDF'
                      : ext === 'docx'
                        ? 'Word'
                        : ext === 'xlsx' || ext === 'xls'
                          ? 'Excel'
                          : 'Text';

                return (
                  <button
                    key={`${file.id}-${idx}`}
                    type="button"
                    className={`upload-recent-item ${safeHighlight === rowIdx ? 'active' : ''}`}
                    onMouseEnter={() => setHighlightedIndex(rowIdx)}
                    onClick={() => onSelectRecentFile(file)}
                  >
                    <div className="upload-recent-left">
                      <Icon size={15} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                      <div className="upload-recent-info">
                        <span className="upload-recent-name">{file.name}</span>
                        <span className="upload-recent-sub">
                          {file.chatTitle} {file.updatedAt ? `· ${formatFileTime(file.updatedAt)}` : ''}
                        </span>
                      </div>
                    </div>
                    <span className="upload-recent-badge">{kindLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="upload-modal-footer">
          <span>Navigate ↑ ↓</span>
          <span>Select ↵</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}

