'use client';

import React, { useState, useMemo } from 'react';
import { FileText, Download, Eye, EyeOff, Loader2, PanelRightOpen } from 'lucide-react';
import {
  parseDocumentBlock,
  downloadDocument,
  SUPPORTED_EXPORT_FORMATS,
  replaceFilenameExtension,
} from '@/lib/documentExport';

export default function DocumentCard({
  raw,
  isStreaming = false,
  renderPreview = null,
  onOpenWorkspace = null,
}) {
  const doc = useMemo(() => parseDocumentBlock(raw), [raw]);
  const [downloadingFmt, setDownloadingFmt] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState('');

  const handleDownload = async (targetFormat = doc.format) => {
    if (isStreaming || downloadingFmt) return;
    setDownloadingFmt(targetFormat);
    setError('');
    try {
      await downloadDocument({
        filename: replaceFilenameExtension(doc.filename, targetFormat),
        format: targetFormat,
        title: doc.title,
        content: doc.content,
      });
    } catch (err) {
      setError(err?.message || 'Gagal membuat file dokumen');
    } finally {
      setDownloadingFmt('');
    }
  };

  const lineCount = doc.content ? doc.content.split('\n').length : 0;

  return (
    <div className="doc-card">
      <div className="doc-card-main">
        <div className="doc-card-left">
          <div className="doc-card-icon">
            <FileText size={18} />
          </div>
          <div className="doc-card-info">
            <div className="doc-card-title-row">
              <span className="doc-card-title">{doc.title || doc.filename}</span>
              <span className="doc-card-badge">{doc.format.toUpperCase()}</span>
            </div>
            <div className="doc-card-meta">
              <span>{doc.filename}</span>
              {isStreaming ? (
                <span>• Menyusun dokumen ({lineCount} baris)...</span>
              ) : (
                <span>• {lineCount} baris</span>
              )}
            </div>
          </div>
        </div>

        <div className="doc-card-actions">
          {onOpenWorkspace && (
            <button
              type="button"
              className="doc-btn secondary"
              onClick={onOpenWorkspace}
              title="Buka di Ruang Kerja sebelah kanan"
            >
              <PanelRightOpen size={13} />
              <span>Ruang Kerja</span>
            </button>
          )}
          {!isStreaming && doc.content && (
            <button
              type="button"
              className="doc-btn secondary"
              onClick={() => setShowPreview((prev) => !prev)}
            >
              {showPreview ? <EyeOff size={13} /> : <Eye size={13} />}
              <span>{showPreview ? 'Tutup' : 'Preview'}</span>
            </button>
          )}

          <button
            type="button"
            className="doc-btn primary"
            onClick={() => handleDownload(doc.format)}
            disabled={isStreaming || Boolean(downloadingFmt) || !doc.content}
          >
            {isStreaming || downloadingFmt === doc.format ? (
              <Loader2 size={13} className="doc-spin" />
            ) : (
              <Download size={13} />
            )}
            <span>
              {isStreaming
                ? 'Menyusun...'
                : downloadingFmt === doc.format
                  ? 'Memproses...'
                  : `Download ${doc.format.toUpperCase()}`}
            </span>
          </button>
        </div>
      </div>

      {!isStreaming && doc.content && (
        <div className="doc-card-alt-row">
          <span className="doc-alt-label">Format lain:</span>
          <div className="doc-alt-chips">
            {SUPPORTED_EXPORT_FORMATS.filter((f) => f.id !== doc.format).map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                className="doc-alt-chip"
                onClick={() => handleDownload(fmt.id)}
                disabled={Boolean(downloadingFmt)}
              >
                {downloadingFmt === fmt.id ? '...' : fmt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <div className="doc-card-error">{error}</div>}

      {showPreview && !isStreaming && doc.content && (
        <div className="doc-card-preview">
          {renderPreview ? renderPreview(doc.content) : <pre>{doc.content}</pre>}
        </div>
      )}
    </div>
  );
}
