'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  Code2,
  Eye,
  Monitor,
  Smartphone,
  Maximize2,
  Minimize2,
  ChevronDown,
  RotateCcw,
  ExternalLink,
  Loader2,
  Layers,
  AlertTriangle,
} from 'lucide-react';
import {
  parseDocumentBlock,
  downloadDocument,
  SUPPORTED_EXPORT_FORMATS,
  replaceFilenameExtension,
} from '@/lib/documentExport';
import { buildArtifactPreviewHtml, getCodeExtension } from '@/lib/artifacts';
import { highlightCode } from '@/lib/syntaxHighlight';
import MermaidDiagram from '@/components/MermaidDiagram';
import InteractiveChart, { parseChartJsonSpec } from '@/components/InteractiveChart';

export default function ArtifactWorkspace({
  isOpen,
  artifacts = [],
  activeArtifact = null,
  onSelectArtifact,
  onClose,
  renderMarkdownPreview,
  widthPercent = 48,
}) {
  const [viewMode, setViewMode] = useState('preview'); // 'preview' | 'code'
  const [viewportMode, setViewportMode] = useState('desktop'); // 'desktop' | 'mobile'
  const [zoomMode, setZoomMode] = useState('100'); // '100' (HD native) | 'fit' | '75' | '50'
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingFmt, setDownloadingFmt] = useState('');
  const [editedCodeMap, setEditedCodeMap] = useState({});
  const [previewErrorState, setPreviewErrorState] = useState({ docKey: '', message: '' });

  const canvasRef = useRef(null);
  const iframeRef = useRef(null);
  const switcherRef = useRef(null);
  const exportRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setCanvasSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, viewMode, activeArtifact?.id]);

  useEffect(() => {
    function handleOutside(e) {
      if (switcherRef.current && !switcherRef.current.contains(e.target)) {
        setSwitcherOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target)) {
        setExportOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  const currentCode = useMemo(() => {
    if (!activeArtifact) return '';
    const override = editedCodeMap[activeArtifact.id];
    return override !== undefined ? override : activeArtifact.code;
  }, [activeArtifact, editedCodeMap]);

  const isEdited =
    Boolean(activeArtifact) && editedCodeMap[activeArtifact.id] !== undefined;

  const parsedDoc = useMemo(() => {
    if (activeArtifact?.kind !== 'document') return null;
    return parseDocumentBlock(currentCode);
  }, [activeArtifact, currentCode]);

  const chartSpec = useMemo(() => {
    if (activeArtifact?.kind !== 'chart') return null;
    return parseChartJsonSpec(currentCode);
  }, [activeArtifact, currentCode]);

  const previewHtmlDoc = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind !== 'web' || activeArtifact.isStreaming) {
      return '';
    }
    return buildArtifactPreviewHtml(
      currentCode,
      activeArtifact.lang,
      activeArtifact.attachedImages || [],
      { artifactId: activeArtifact.id }
    );
  }, [activeArtifact, currentCode]);

  const previewDocKey = activeArtifact
    ? `${activeArtifact.id}:${currentCode.length}`
    : '';

  useEffect(() => {
    function onMessage(e) {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const payload = e.data;
      if (
        payload &&
        payload.type === 'workspace-preview-error' &&
        payload.artifactId === activeArtifact?.id &&
        payload.message
      ) {
        setPreviewErrorState({
          docKey: previewDocKey,
          message: String(payload.message),
        });
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeArtifact?.id, previewDocKey]);

  const activePreviewError =
    previewErrorState.docKey === previewDocKey ? previewErrorState.message : '';

  const exportHtmlDoc = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind !== 'web' || activeArtifact.isStreaming) {
      return '';
    }
    return buildArtifactPreviewHtml(
      currentCode,
      activeArtifact.lang,
      activeArtifact.attachedImages || []
    );
  }, [activeArtifact, currentCode]);

  const codeTokens = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind !== 'code') return [];
    return highlightCode(currentCode, activeArtifact.lang);
  }, [activeArtifact, currentCode]);

  if (!activeArtifact) {
    return null;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadWeb = () => {
    const ext =
      activeArtifact.kind === 'web'
        ? activeArtifact.lang === 'svg'
          ? 'svg'
          : 'html'
        : getCodeExtension(activeArtifact.lang);
    const mime =
      ext === 'svg'
        ? 'image/svg+xml;charset=utf-8'
        : ext === 'html'
          ? 'text/html;charset=utf-8'
          : 'text/plain;charset=utf-8';
    const contentToSave =
      activeArtifact.kind === 'web' && exportHtmlDoc ? exportHtmlDoc : currentCode;
    const blob = new Blob([contentToSave], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeArtifact.title || 'workspace').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportOpen(false);
  };

  const handleOpenNewTab = () => {
    const htmlDoc = exportHtmlDoc || previewHtmlDoc;
    if (!htmlDoc) return;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setExportOpen(false);
  };

  const handleDownloadDoc = async (fmt) => {
    if (!parsedDoc || downloadingFmt) return;
    setDownloadingFmt(fmt);
    try {
      await downloadDocument({
        filename: replaceFilenameExtension(parsedDoc.filename, fmt),
        format: fmt,
        title: parsedDoc.title,
        content: parsedDoc.content,
      });
      setExportOpen(false);
    } finally {
      setDownloadingFmt('');
    }
  };

  const lineCount = currentCode ? currentCode.split('\n').length : 0;

  // Compute proportional desktop scaling for web preview inside pane width
  const padX = 16;
  const availW = Math.max(240, canvasSize.width - padX);
  const availH = Math.max(300, canvasSize.height - padX);
  const virtualDesktopW = 1120;
  let frameScale = 1;
  if (activeArtifact.kind === 'web' && viewportMode === 'desktop') {
    if (zoomMode === 'fit') {
      frameScale = availW < virtualDesktopW ? availW / virtualDesktopW : 1;
    } else if (zoomMode === '75') {
      frameScale = 0.75;
    } else if (zoomMode === '50') {
      frameScale = 0.5;
    } else {
      frameScale = 1;
    }
  }

  return (
    <aside
      className={`artifact-pane ${isOpen ? 'open' : 'closed'} ${isFullscreen ? 'fullscreen' : ''}`}
      style={!isFullscreen ? { '--artifact-pane-width': `${widthPercent}%` } : undefined}
      aria-label="Ruang Kerja Artifact"
      aria-hidden={!isOpen}
    >
      {/* Top Header Bar (Claude-style) */}
      <div className="artifact-header">
        <div className="artifact-header-left" ref={switcherRef}>
          <button
            type="button"
            className="artifact-switcher-btn"
            onClick={() => artifacts.length > 1 && setSwitcherOpen((prev) => !prev)}
            title={activeArtifact.title}
          >
            <Layers size={14} style={{ color: 'var(--accent-coral)', flexShrink: 0 }} />
            <span className="artifact-title-text">{activeArtifact.title}</span>
            {artifacts.length > 1 && (
              <>
                <span className="artifact-count-pill">{artifacts.length}</span>
                <ChevronDown size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              </>
            )}
          </button>

          {switcherOpen && artifacts.length > 1 && (
            <div className="plus-menu-popover artifact-switcher-menu" role="menu">
              <div className="template-popover-header">Pilih Artifact</div>
              {artifacts.map((art, i) => (
                <button
                  key={art.id}
                  type="button"
                  className={`plus-menu-item ${art.id === activeArtifact.id ? 'active' : ''}`}
                  onClick={() => {
                    onSelectArtifact?.(art.id);
                    setSwitcherOpen(false);
                  }}
                >
                  <span className="artifact-switch-label">
                    {i + 1}. {art.title}
                  </span>
                  <span className="artifact-switch-tag">{art.subtitle}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="artifact-header-actions">
          {/* Export menu */}
          <div className="artifact-export-wrap" ref={exportRef}>
            {activeArtifact.kind === 'document' ? (
              <button
                type="button"
                className="artifact-export-btn"
                onClick={() => setExportOpen((prev) => !prev)}
                disabled={activeArtifact.isStreaming || Boolean(downloadingFmt)}
              >
                <Download size={13} />
                <span>{downloadingFmt ? 'Exporting...' : 'Export'}</span>
                <ChevronDown size={12} />
              </button>
            ) : activeArtifact.kind === 'web' || activeArtifact.kind === 'code' ? (
              <button
                type="button"
                className="artifact-export-btn"
                onClick={() => setExportOpen((prev) => !prev)}
                disabled={activeArtifact.isStreaming}
              >
                <Download size={13} />
                <span>Export</span>
                <ChevronDown size={12} />
              </button>
            ) : null}

            {exportOpen && activeArtifact.kind === 'document' && parsedDoc && (
              <div className="plus-menu-popover artifact-export-menu" role="menu">
                <div className="template-popover-header">Format Unduhan</div>
                {SUPPORTED_EXPORT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    className="plus-menu-item"
                    onClick={() => handleDownloadDoc(fmt.id)}
                  >
                    <span>
                      {fmt.id === parsedDoc.format ? `${fmt.label} (Utama)` : fmt.label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {exportOpen && (activeArtifact.kind === 'web' || activeArtifact.kind === 'code') && (
              <div className="plus-menu-popover artifact-export-menu" role="menu">
                <button
                  type="button"
                  className="plus-menu-item"
                  onClick={handleDownloadWeb}
                >
                  <span className="plus-menu-left">
                    <Download size={14} />
                    <span>
                      Download .
                      {activeArtifact.kind === 'web'
                        ? activeArtifact.lang === 'svg'
                          ? 'svg'
                          : 'html'
                        : getCodeExtension(activeArtifact.lang)}
                    </span>
                  </span>
                </button>
                {activeArtifact.kind === 'web' && previewHtmlDoc && (
                  <button
                    type="button"
                    className="plus-menu-item"
                    onClick={handleOpenNewTab}
                  >
                    <span className="plus-menu-left">
                      <ExternalLink size={14} />
                      <span>Buka di Tab Baru</span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-ghost-btn"
            onClick={handleCopy}
            title="Salin kode"
            aria-label="Salin kode"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>

          <button
            type="button"
            className="icon-ghost-btn artifact-fullscreen-btn"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            type="button"
            className="icon-ghost-btn"
            onClick={() => {
              setIsFullscreen(false);
              onClose?.();
            }}
            title="Tutup Ruang Kerja"
            aria-label="Tutup Ruang Kerja"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Sub-toolbar */}
      <div className="artifact-subbar">
        <div className="artifact-view-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'preview'}
            className={`artifact-tab-btn ${viewMode === 'preview' ? 'active' : ''}`}
            onClick={() => setViewMode('preview')}
          >
            <Eye size={13} />
            <span>Preview</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'code'}
            className={`artifact-tab-btn ${viewMode === 'code' ? 'active' : ''}`}
            onClick={() => setViewMode('code')}
          >
            <Code2 size={13} />
            <span>Code</span>
          </button>
        </div>

        <div className="artifact-subbar-right">
          {isEdited && (
            <button
              type="button"
              className="artifact-tool-btn"
              onClick={() =>
                setEditedCodeMap((prev) => {
                  const next = { ...prev };
                  delete next[activeArtifact.id];
                  return next;
                })
              }
              title="Kembalikan ke kode asli AI"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          )}

          {viewMode === 'preview' && activeArtifact.kind === 'web' && (
            <>
              <div className="artifact-device-group" role="group" aria-label="Ukuran layar preview">
                <button
                  type="button"
                  className={`artifact-tool-btn ${viewportMode === 'desktop' ? 'active' : ''}`}
                  onClick={() => setViewportMode('desktop')}
                  title="Tampilan Desktop"
                >
                  <Monitor size={13} />
                </button>
                <button
                  type="button"
                  className={`artifact-tool-btn ${viewportMode === 'mobile' ? 'active' : ''}`}
                  onClick={() => setViewportMode('mobile')}
                  title="Tampilan Mobile (HP)"
                >
                  <Smartphone size={13} />
                </button>
              </div>

              {viewportMode === 'desktop' && (
                <select
                  className="artifact-zoom-select"
                  value={zoomMode}
                  onChange={(e) => setZoomMode(e.target.value)}
                  aria-label="Zoom preview"
                >
                  <option value="100">HD (100%)</option>
                  <option value="fit">Fit 1120px ({Math.round((availW < virtualDesktopW ? availW / virtualDesktopW : 1) * 100)}%)</option>
                  <option value="75">75%</option>
                  <option value="50">50%</option>
                </select>
              )}
            </>
          )}
        </div>
      </div>

      {/* Main Artifact Stage */}
      <div className="artifact-body" ref={canvasRef}>
        {viewMode === 'code' ? (
          <textarea
            className="artifact-code-editor"
            value={currentCode}
            onChange={(e) =>
              setEditedCodeMap((prev) => ({
                ...prev,
                [activeArtifact.id]: e.target.value,
              }))
            }
            readOnly={activeArtifact.isStreaming}
            spellCheck={false}
            aria-label="Editor kode artifact"
          />
        ) : activeArtifact.isStreaming ? (
          <div className="artifact-streaming-box">
            <Loader2 size={24} className="doc-spin" style={{ color: 'var(--accent-coral)' }} />
            <div className="artifact-streaming-title">Menyusun di Ruang Kerja...</div>
            <div className="artifact-streaming-sub">
              {activeArtifact.subtitle} · {lineCount} baris
            </div>
            <pre className="artifact-streaming-snippet">
              <code>{currentCode.slice(-1200)}</code>
            </pre>
          </div>
        ) : activeArtifact.kind === 'web' ? (
          <div className="artifact-web-stage">
            {(activeArtifact.isTruncated || activePreviewError) && (
              <div className="artifact-warning-bar" role="status">
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>
                  {activeArtifact.isTruncated
                    ? 'Output kode HTML terpotong sebelum selesai (tag penutup atau <script> belum lengkap). Ketik "lanjutkan" atau minta AI kirim ulang versi utuh.'
                    : `Error JavaScript di Preview: ${activePreviewError}`}
                </span>
              </div>
            )}
            <div className="artifact-web-canvas">
              {viewportMode === 'mobile' ? (
                <iframe
                  ref={iframeRef}
                  className="artifact-web-iframe mobile"
                  sandbox="allow-scripts allow-downloads allow-modals allow-popups"
                  srcDoc={previewHtmlDoc}
                  title={activeArtifact.title}
                />
              ) : zoomMode === '100' ? (
                <iframe
                  ref={iframeRef}
                  className="artifact-web-iframe"
                  sandbox="allow-scripts allow-downloads allow-modals allow-popups"
                  srcDoc={previewHtmlDoc}
                  title={activeArtifact.title}
                />
              ) : (
                <div
                  className="artifact-web-scaled-wrap"
                  style={{
                    width: `${Math.floor((zoomMode === '100' ? Math.max(availW, virtualDesktopW) : virtualDesktopW) * frameScale)}px`,
                    height: `${availH}px`,
                  }}
                >
                  <iframe
                    ref={iframeRef}
                    className="artifact-web-iframe"
                    style={{
                      width: `${zoomMode === '100' ? Math.max(availW, virtualDesktopW) : virtualDesktopW}px`,
                      height: `${Math.max(320, Math.round(availH / frameScale))}px`,
                      transform: `scale(${frameScale})`,
                      transformOrigin: 'top left',
                    }}
                    sandbox="allow-scripts allow-downloads allow-modals allow-popups"
                    srcDoc={previewHtmlDoc}
                    title={activeArtifact.title}
                  />
                </div>
              )}
            </div>
          </div>
        ) : activeArtifact.kind === 'document' && parsedDoc ? (
          <div className="artifact-doc-canvas">
            <div className="artifact-doc-paper">
              {renderMarkdownPreview ? (
                renderMarkdownPreview(parsedDoc.content, activeArtifact.id)
              ) : (
                <pre>{parsedDoc.content}</pre>
              )}
            </div>
          </div>
        ) : activeArtifact.kind === 'mermaid' ? (
          <div className="artifact-doc-canvas">
            <MermaidDiagram code={currentCode} isStreaming={false} />
          </div>
        ) : activeArtifact.kind === 'chart' && chartSpec ? (
          <div className="artifact-doc-canvas">
            <InteractiveChart spec={chartSpec} />
          </div>
        ) : (
          <div className="artifact-code-view">
            <pre className="md-code-pre artifact-code-pre">
              <code>
                {codeTokens.map((tok, idx) => {
                  if (tok.type === 'plain') return tok.text;
                  if (tok.type === 'color') {
                    return (
                      <span key={idx} className="tok-color">
                        <span
                          className="tok-color-swatch"
                          style={{ backgroundColor: tok.text }}
                          aria-hidden="true"
                        />
                        {tok.text}
                      </span>
                    );
                  }
                  return (
                    <span key={idx} className={`tok-${tok.type}`}>
                      {tok.text}
                    </span>
                  );
                })}
              </code>
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
