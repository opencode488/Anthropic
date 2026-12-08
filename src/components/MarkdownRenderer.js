'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Copy,
  Check,
  Eye,
  Code2,
  Download,
  Monitor,
  Smartphone,
  Maximize2,
  X,
  ChevronDown,
  ChevronRight,
  Brain,
  BarChart3,
  PanelRightOpen,
  Globe,
  Loader2,
  FileCode,
  GitBranch,
} from 'lucide-react';
import { highlightCode } from '@/lib/syntaxHighlight';
import DocumentCard from '@/components/DocumentCard';
import MermaidDiagram from '@/components/MermaidDiagram';
import InteractiveChart, {
  parseChartJsonSpec,
  tableToChartSpec,
} from '@/components/InteractiveChart';

function resolveAttachedImages(code, attachedImages = []) {
  if (!Array.isArray(attachedImages) || attachedImages.length === 0) {
    return code;
  }
  let resolved = String(code || '');
  attachedImages.forEach((img, idx) => {
    if (!img?.dataUrl) return;
    const tokenRe = new RegExp(`attached-image-${idx + 1}\\b`, 'gi');
    resolved = resolved.replace(tokenRe, img.dataUrl);
    if (img.name) {
      const escapedName = img.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      resolved = resolved.replace(
        new RegExp(`(["'])([^"']*\\/)?${escapedName}\\1`, 'gi'),
        `$1${img.dataUrl}$1`
      );
    }
  });
  if (attachedImages[0]?.dataUrl) {
    resolved = resolved.replace(
      /(["'])(?:\.?\/)?(?:images?\/|assets?\/)?logo\.(?:png|jpe?g|webp|svg|gif)\1/gi,
      `$1${attachedImages[0].dataUrl}$1`
    );
  }
  return resolved;
}

function buildPreviewHtml(code, lang, attachedImages = []) {
  const hydrated = resolveAttachedImages(code, attachedImages);
  if (lang === 'svg') {
    return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><style>html,body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#ffffff;overflow:auto;}svg{max-width:100%;height:auto;}</style></head>
<body>${hydrated}</body>
</html>`;
  }
  const trimmed = hydrated.trim();
  if (/^<!doctype/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    return hydrated;
  }
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body>${hydrated}</body>
</html>`;
}

function ThinkingBlock({ text, isStreaming = false }) {
  const [open, setOpen] = useState(false);
  const trimmed = text.trim();
  if (!trimmed && !isStreaming) return null;

  return (
    <div className="md-think-box">
      <button
        type="button"
        className="md-think-toggle"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <Brain size={13} style={{ color: 'var(--accent-coral)', flexShrink: 0 }} />
        <span>
          {isStreaming ? 'Sedang berpikir...' : 'Proses berpikir (klik untuk lihat)'}
        </span>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {open && trimmed && <div className="md-think-body">{trimmed}</div>}
    </div>
  );
}

function ScaledPreviewCanvas({
  previewDoc,
  viewportMode,
  isFullscreen = false,
}) {
  const canvasRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = isFullscreen ? 12 : 8;
  const availWidth = Math.max(0, size.width - pad * 2);
  const targetHeight = isFullscreen
    ? Math.max(260, size.height - pad * 2)
    : availWidth > 0 && availWidth < 520
      ? 360
      : 440;

  const shouldScaleDesktop =
    viewportMode === 'desktop' && availWidth > 0 && availWidth < 460;
  const virtualDesktopW = 1024;
  const scale = shouldScaleDesktop ? availWidth / virtualDesktopW : 1;

  return (
    <div
      ref={canvasRef}
      className={isFullscreen ? 'md-preview-fullscreen-canvas' : 'md-preview-canvas'}
    >
      {viewportMode === 'mobile' ? (
        <iframe
          className={
            isFullscreen
              ? 'md-preview-fullscreen-frame mobile'
              : 'md-preview-frame mobile'
          }
          style={!isFullscreen ? { height: `${targetHeight}px` } : undefined}
          sandbox="allow-scripts"
          srcDoc={previewDoc}
          title={isFullscreen ? 'Fullscreen Mobile Web Preview' : 'Mobile Live Web Preview'}
        />
      ) : shouldScaleDesktop ? (
        <div
          className="md-preview-scaled-box"
          style={{
            width: `${availWidth}px`,
            height: `${targetHeight}px`,
          }}
        >
          <iframe
            className={
              isFullscreen ? 'md-preview-fullscreen-frame' : 'md-preview-frame'
            }
            style={{
              width: `${virtualDesktopW}px`,
              height: `${Math.max(320, Math.round(targetHeight / scale))}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            sandbox="allow-scripts"
            srcDoc={previewDoc}
            title={isFullscreen ? 'Fullscreen Desktop Web Preview' : 'Desktop Live Web Preview'}
          />
        </div>
      ) : (
        <iframe
          className={
            isFullscreen ? 'md-preview-fullscreen-frame' : 'md-preview-frame'
          }
          style={!isFullscreen ? { height: `${targetHeight}px` } : undefined}
          sandbox="allow-scripts"
          srcDoc={previewDoc}
          title={isFullscreen ? 'Fullscreen Live Web Preview' : 'Live Web Preview'}
        />
      )}
    </div>
  );
}

function extractHtmlTitleInline(code) {
  const m = String(code || '').match(/<title[^>]*>([^<]+)<\/title>/i);
  return m && m[1]?.trim() ? m[1].trim().slice(0, 64) : '';
}

function extractCodeTitleInline(lang, code) {
  const firstLines = String(code || '').split('\n').slice(0, 5);
  for (const line of firstLines) {
    const fileHint = line.match(/(?:file|filename)\s*[:=]\s*([^\s*]+)/i);
    if (fileHint && fileHint[1]) return fileHint[1].trim().slice(0, 48);
  }
  const map = {
    js: 'Script JavaScript',
    javascript: 'Script JavaScript',
    jsx: 'Komponen React',
    ts: 'Script TypeScript',
    tsx: 'Komponen TypeScript',
    py: 'Script Python',
    python: 'Script Python',
    css: 'Stylesheet CSS',
    scss: 'Stylesheet SCSS',
    sql: 'Query SQL',
    json: 'Data JSON',
    bash: 'Perintah Shell',
    sh: 'Perintah Shell',
  };
  const key = String(lang || '').toLowerCase();
  return map[key] || `Kode ${(lang || 'text').toUpperCase()}`;
}

function VisualArtifactCard({
  kind,
  title,
  badge,
  isStreaming = false,
  lineCount = 0,
  isActiveArtifact = false,
  onOpenWorkspace,
  children,
}) {
  const [expanded, setExpanded] = useState(false);
  const Icon = kind === 'mermaid' ? GitBranch : BarChart3;

  return (
    <div className="md-artifact-wrap">
      <div
        className={`md-artifact-card ${isActiveArtifact ? 'active' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenWorkspace?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenWorkspace?.();
          }
        }}
      >
        <div className="md-artifact-left">
          <div className="md-artifact-icon">
            {isStreaming ? (
              <Loader2 size={17} className="doc-spin" />
            ) : (
              <Icon size={17} />
            )}
          </div>
          <div className="md-artifact-info">
            <div className="md-artifact-title">{title}</div>
            <div className="md-artifact-meta">
              <span className="doc-card-badge">{badge}</span>
              <span>
                {isStreaming
                  ? `Menyusun di Ruang Kerja (${lineCount} baris)...`
                  : 'Klik untuk lihat di Ruang Kerja'}
              </span>
            </div>
          </div>
        </div>

        <div className="md-artifact-actions" onClick={(e) => e.stopPropagation()}>
          {onOpenWorkspace && (
            <button
              type="button"
              className={`doc-btn ${isActiveArtifact ? 'primary' : 'secondary'}`}
              onClick={onOpenWorkspace}
            >
              <PanelRightOpen size={13} />
              <span>{isActiveArtifact ? 'Aktif' : 'Ruang Kerja'}</span>
            </button>
          )}
          {!isStreaming && (
            <button
              type="button"
              className="doc-btn secondary"
              onClick={() => setExpanded((prev) => !prev)}
            >
              <Eye size={13} />
              <span>{expanded ? 'Tutup' : 'Lihat'}</span>
            </button>
          )}
        </div>
      </div>

      {expanded && !isStreaming && <div style={{ marginTop: '6px' }}>{children}</div>}
    </div>
  );
}

function CodeBlock({
  language,
  code,
  isStreaming = false,
  attachedImages = [],
  onOpenWorkspace = null,
  isActiveArtifact = false,
}) {
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [viewportMode, setViewportMode] = useState('desktop');

  const langLower = String(language || '').trim().toLowerCase();
  const isWebArtifact = langLower === 'html' || langLower === 'htm' || langLower === 'svg';
  const canPreview = !isStreaming && isWebArtifact;
  const lineCount = code ? code.split('\n').length : 0;
  const artifactTitle = isWebArtifact
    ? langLower === 'svg'
      ? 'Grafik Vektor SVG'
      : extractHtmlTitleInline(code) || 'Aplikasi Web / HTML'
    : extractCodeTitleInline(langLower, code);

  const tokens = useMemo(() => highlightCode(code, language), [code, language]);
  const previewDoc = useMemo(
    () =>
      (previewOpen || fullscreenOpen) && canPreview
        ? buildPreviewHtml(code, langLower, attachedImages)
        : '',
    [previewOpen, fullscreenOpen, canPreview, code, langLower, attachedImages]
  );

  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFullscreenOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenOpen]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadCode = () => {
    const ext = langLower === 'svg' ? 'svg' : 'html';
    const mime = langLower === 'svg' ? 'image/svg+xml;charset=utf-8' : 'text/html;charset=utf-8';
    const exportSource = resolveAttachedImages(code, attachedImages);
    const blob = new Blob([exportSource], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `preview.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (isWebArtifact || onOpenWorkspace) {
    return (
      <div className="md-artifact-wrap">
        <div
          className={`md-artifact-card ${isActiveArtifact ? 'active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => {
            if (onOpenWorkspace) onOpenWorkspace();
            else if (canPreview) setFullscreenOpen(true);
            else setInlineExpanded((prev) => !prev);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (onOpenWorkspace) onOpenWorkspace();
              else if (canPreview) setFullscreenOpen(true);
              else setInlineExpanded((prev) => !prev);
            }
          }}
        >
          <div className="md-artifact-left">
            <div className="md-artifact-icon">
              {isStreaming ? (
                <Loader2 size={17} className="doc-spin" />
              ) : isWebArtifact ? (
                <Globe size={17} />
              ) : (
                <FileCode size={17} />
              )}
            </div>
            <div className="md-artifact-info">
              <div className="md-artifact-title">{artifactTitle}</div>
              <div className="md-artifact-meta">
                <span className="doc-card-badge">{(langLower || 'TEXT').toUpperCase()}</span>
                <span>
                  {isStreaming
                    ? `Menyusun di Ruang Kerja (${lineCount} baris)...`
                    : `${lineCount} baris · Klik untuk buka di Ruang Kerja`}
                </span>
              </div>
            </div>
          </div>

          <div
            className="md-artifact-actions"
            onClick={(e) => e.stopPropagation()}
          >
            {onOpenWorkspace && (
              <button
                type="button"
                className={`doc-btn ${isActiveArtifact ? 'primary' : 'secondary'}`}
                onClick={onOpenWorkspace}
                title="Buka preview & kode di Ruang Kerja"
              >
                <PanelRightOpen size={13} />
                <span>{isActiveArtifact ? 'Aktif' : 'Ruang Kerja'}</span>
              </button>
            )}
            <button
              type="button"
              className="doc-btn secondary"
              onClick={() => setInlineExpanded((prev) => !prev)}
              title={inlineExpanded ? 'Sembunyikan kode di chat' : 'Intip kode di chat'}
            >
              <Code2 size={13} />
              <span>{inlineExpanded ? 'Tutup' : 'Kode'}</span>
            </button>
          </div>
        </div>

        {inlineExpanded && (
          <div className="md-code-block" style={{ marginTop: '6px' }}>
            <div className="md-code-header">
              <span className="md-code-lang">
                {language || 'text'}
                {isStreaming ? ` · ${lineCount} baris...` : ''}
              </span>
              <div className="md-code-actions">
                {canPreview && (
                  <>
                    <button
                      type="button"
                      className={`md-code-copy-btn ${previewOpen ? 'active' : ''}`}
                      onClick={() => setPreviewOpen((prev) => !prev)}
                    >
                      {previewOpen ? <Code2 size={12} /> : <Eye size={12} />}
                      <span>{previewOpen ? 'Code' : 'Preview'}</span>
                    </button>
                    <button
                      type="button"
                      className="md-code-copy-btn"
                      onClick={() => setFullscreenOpen(true)}
                      title="Buka preview layar penuh"
                    >
                      <Maximize2 size={12} />
                    </button>
                    <button
                      type="button"
                      className="md-code-copy-btn"
                      onClick={handleDownloadCode}
                      title={`Download .${langLower === 'svg' ? 'svg' : 'html'}`}
                    >
                      <Download size={12} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="md-code-copy-btn"
                  onClick={handleCopy}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {previewOpen && canPreview ? (
              <div className="md-preview-shell">
                <div className="md-preview-bar">
                  <span className="md-preview-label">Live Preview (Sandboxed)</span>
                  <div className="md-preview-devices">
                    <button
                      type="button"
                      className={`md-code-copy-btn ${viewportMode === 'desktop' ? 'active' : ''}`}
                      onClick={() => setViewportMode('desktop')}
                    >
                      <Monitor size={12} />
                    </button>
                    <button
                      type="button"
                      className={`md-code-copy-btn ${viewportMode === 'mobile' ? 'active' : ''}`}
                      onClick={() => setViewportMode('mobile')}
                    >
                      <Smartphone size={12} />
                    </button>
                    <button
                      type="button"
                      className="md-code-copy-btn"
                      onClick={() => setFullscreenOpen(true)}
                    >
                      <Maximize2 size={12} />
                    </button>
                  </div>
                </div>
                <ScaledPreviewCanvas
                  previewDoc={previewDoc}
                  viewportMode={viewportMode}
                  isFullscreen={false}
                />
              </div>
            ) : (
              <pre className="md-code-pre">
                <code>
                  {tokens.map((tok, idx) => {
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
            )}
          </div>
        )}

        {fullscreenOpen && canPreview && (
          <div
            className="md-preview-fullscreen-backdrop"
            onClick={() => setFullscreenOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen Live Web Preview"
          >
            <div
              className="md-preview-fullscreen-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="md-preview-bar">
                <span className="md-preview-label">Live Preview · Fullscreen</span>
                <div className="md-preview-devices">
                  <button
                    type="button"
                    className={`md-code-copy-btn ${viewportMode === 'desktop' ? 'active' : ''}`}
                    onClick={() => setViewportMode('desktop')}
                  >
                    <Monitor size={12} />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    className={`md-code-copy-btn ${viewportMode === 'mobile' ? 'active' : ''}`}
                    onClick={() => setViewportMode('mobile')}
                  >
                    <Smartphone size={12} />
                    <span>Mobile</span>
                  </button>
                  <button
                    type="button"
                    className="md-code-copy-btn"
                    onClick={handleDownloadCode}
                  >
                    <Download size={12} />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    className="md-code-copy-btn"
                    onClick={() => setFullscreenOpen(false)}
                  >
                    <X size={13} />
                    <span>Tutup</span>
                  </button>
                </div>
              </div>
              <ScaledPreviewCanvas
                previewDoc={previewDoc}
                viewportMode={viewportMode}
                isFullscreen={true}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span className="md-code-lang">
          {language || 'text'}
          {isStreaming ? ` · ${code.split('\n').length} baris...` : ''}
        </span>
        <div className="md-code-actions">
          {onOpenWorkspace && (
            <button
              type="button"
              className={`md-code-copy-btn ${isActiveArtifact ? 'active' : ''}`}
              onClick={onOpenWorkspace}
              title="Buka di Ruang Kerja sebelah kanan"
              aria-label="Buka di Ruang Kerja"
            >
              <PanelRightOpen size={12} />
              <span>Workspace</span>
            </button>
          )}
          {canPreview && (
            <>
              <button
                type="button"
                className={`md-code-copy-btn ${previewOpen ? 'active' : ''}`}
                onClick={() => setPreviewOpen((prev) => !prev)}
                aria-label={previewOpen ? 'Show code' : 'Live preview'}
              >
                {previewOpen ? <Code2 size={12} /> : <Eye size={12} />}
                <span>{previewOpen ? 'Code' : 'Preview'}</span>
              </button>
              <button
                type="button"
                className="md-code-copy-btn"
                onClick={() => setFullscreenOpen(true)}
                title="Buka preview layar penuh"
                aria-label="Fullscreen preview"
              >
                <Maximize2 size={12} />
              </button>
              <button
                type="button"
                className="md-code-copy-btn"
                onClick={handleDownloadCode}
                title={`Download .${langLower === 'svg' ? 'svg' : 'html'}`}
                aria-label="Download file"
              >
                <Download size={12} />
              </button>
            </>
          )}
          <button
            type="button"
            className="md-code-copy-btn"
            onClick={handleCopy}
            aria-label="Copy code"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {previewOpen && canPreview ? (
        <div className="md-preview-shell">
          <div className="md-preview-bar">
            <span className="md-preview-label">Live Preview (Sandboxed)</span>
            <div className="md-preview-devices">
              <button
                type="button"
                className={`md-code-copy-btn ${viewportMode === 'desktop' ? 'active' : ''}`}
                onClick={() => setViewportMode('desktop')}
                title="Desktop view"
              >
                <Monitor size={12} />
              </button>
              <button
                type="button"
                className={`md-code-copy-btn ${viewportMode === 'mobile' ? 'active' : ''}`}
                onClick={() => setViewportMode('mobile')}
                title="Mobile view"
              >
                <Smartphone size={12} />
              </button>
              <button
                type="button"
                className="md-code-copy-btn"
                onClick={() => setFullscreenOpen(true)}
                title="Layar penuh"
                aria-label="Fullscreen preview"
              >
                <Maximize2 size={12} />
              </button>
            </div>
          </div>
          <ScaledPreviewCanvas
            previewDoc={previewDoc}
            viewportMode={viewportMode}
            isFullscreen={false}
          />
        </div>
      ) : (
        <pre className="md-code-pre">
          <code>
            {tokens.map((tok, idx) => {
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
      )}

      {fullscreenOpen && canPreview && (
        <div
          className="md-preview-fullscreen-backdrop"
          onClick={() => setFullscreenOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen Live Web Preview"
        >
          <div
            className="md-preview-fullscreen-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md-preview-bar">
              <span className="md-preview-label">Live Preview · Fullscreen</span>
              <div className="md-preview-devices">
                <button
                  type="button"
                  className={`md-code-copy-btn ${viewportMode === 'desktop' ? 'active' : ''}`}
                  onClick={() => setViewportMode('desktop')}
                  title="Desktop view"
                >
                  <Monitor size={12} />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  className={`md-code-copy-btn ${viewportMode === 'mobile' ? 'active' : ''}`}
                  onClick={() => setViewportMode('mobile')}
                  title="Mobile view"
                >
                  <Smartphone size={12} />
                  <span>Mobile</span>
                </button>
                <button
                  type="button"
                  className="md-code-copy-btn"
                  onClick={handleDownloadCode}
                  title={`Download .${langLower === 'svg' ? 'svg' : 'html'}`}
                >
                  <Download size={12} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  className="md-code-copy-btn"
                  onClick={() => setFullscreenOpen(false)}
                  aria-label="Tutup preview layar penuh"
                >
                  <X size={13} />
                  <span>Tutup</span>
                </button>
              </div>
            </div>
            <ScaledPreviewCanvas
              previewDoc={previewDoc}
              viewportMode={viewportMode}
              isFullscreen={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function renderInline(text, keyPrefix = 'in') {
  const tokens = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code key={key} className="md-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function isTableDivider(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function parseTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function MarkdownTableBlock({ headers, rows, keyPrefix }) {
  const [showChart, setShowChart] = useState(false);
  const chartSpec = useMemo(() => tableToChartSpec(headers, rows), [headers, rows]);

  return (
    <div className="md-table-section">
      {chartSpec && (
        <div className="md-table-toolbar">
          <button
            type="button"
            className={`md-table-chart-btn ${showChart ? 'active' : ''}`}
            onClick={() => setShowChart((prev) => !prev)}
          >
            <BarChart3 size={13} />
            <span>{showChart ? 'Sembunyikan Grafik' : 'Lihat Grafik'}</span>
          </button>
        </div>
      )}
      {showChart && chartSpec && <InteractiveChart spec={chartSpec} compact />}
      <div className="md-table-wrap">
        <table className="md-table">
          <thead>
            <tr>
              {headers.map((h, ci) => (
                <th key={ci}>{renderInline(h, `${keyPrefix}-th-${ci}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri}>
                {headers.map((_, ci) => (
                  <td key={ci}>
                    {renderInline(row[ci] || '', `${keyPrefix}-td-${ri}-${ci}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function renderMarkdownBlocks(text, keyPrefix) {
  const lines = text.split('\n');
  const elements = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      elements.push(<hr key={`${keyPrefix}-hr-${blockIdx++}`} className="md-hr" />);
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = `h${level}`;
      elements.push(
        <Tag key={`${keyPrefix}-h-${blockIdx++}`} className={`md-h${level}`}>
          {renderInline(headingMatch[2], `${keyPrefix}-hi-${blockIdx}`)}
        </Tag>
      );
      i += 1;
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <MarkdownTableBlock
          key={`${keyPrefix}-tbl-${blockIdx++}`}
          headers={headers}
          rows={rows}
          keyPrefix={`${keyPrefix}-t-${blockIdx}`}
        />
      );
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote key={`${keyPrefix}-bq-${blockIdx++}`} className="md-blockquote">
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `${keyPrefix}-bqi-${blockIdx}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`${keyPrefix}-ul-${blockIdx++}`} className="md-list">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${keyPrefix}-uli-${blockIdx}-${li}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`${keyPrefix}-ol-${blockIdx++}`} className="md-list ordered">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${keyPrefix}-oli-${blockIdx}-${li}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    elements.push(
      <p key={`${keyPrefix}-p-${blockIdx++}`} className="md-paragraph">
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `${keyPrefix}-pi-${blockIdx}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return elements;
}

/**
 * Safe zero-dependency Markdown renderer with fenced code block copy support.
 */
export default function MarkdownRenderer({
  content = '',
  isStreaming = false,
  attachedImages = [],
  msgIndex = 0,
  onOpenWorkspace = null,
  activeArtifactId = null,
}) {
  // Split optional <think>...</think> blocks first (including unclosed <think> during streaming)
  const partsWithThinking = [];
  const thinkRe = /<think>([\s\S]*?)<\/think>/g;
  let thinkLast = 0;
  let tMatch;
  let tIdx = 0;

  while ((tMatch = thinkRe.exec(content)) !== null) {
    if (tMatch.index > thinkLast) {
      partsWithThinking.push({
        kind: 'markdown',
        value: content.slice(thinkLast, tMatch.index),
        key: `mk-${tIdx++}`,
      });
    }
    partsWithThinking.push({
      kind: 'think',
      value: tMatch[1],
      isStreaming: false,
      key: `th-${tIdx++}`,
    });
    thinkLast = thinkRe.lastIndex;
  }

  if (thinkLast < content.length) {
    const tail = content.slice(thinkLast);
    const openThink = tail.match(/^([\s\S]*?)<think>([\s\S]*)$/);
    if (openThink) {
      if (openThink[1]) {
        partsWithThinking.push({
          kind: 'markdown',
          value: openThink[1],
          key: `mk-${tIdx++}`,
        });
      }
      partsWithThinking.push({
        kind: 'think',
        value: openThink[2],
        isStreaming,
        key: `th-${tIdx++}`,
      });
    } else {
      partsWithThinking.push({
        kind: 'markdown',
        value: tail,
        key: `mk-${tIdx++}`,
      });
    }
  }

  const segments = [];
  let segIdx = 0;

  for (const part of partsWithThinking) {
    if (part.kind === 'think') {
      segments.push({
        type: 'think',
        value: part.value,
        isStreaming: part.isStreaming,
        key: part.key,
      });
      continue;
    }

    const chunk = part.value;
    const fenceRegex = /```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = fenceRegex.exec(chunk)) !== null) {
      if (match.index > lastIndex) {
        segments.push({
          type: 'markdown',
          value: chunk.slice(lastIndex, match.index),
          key: `md-${segIdx++}`,
        });
      }
      segments.push({
        type: 'code',
        language: match[1] || 'text',
        value: match[2].replace(/\n$/, ''),
        isStreaming: false,
        key: `code-${segIdx++}`,
      });
      lastIndex = fenceRegex.lastIndex;
    }

    if (lastIndex < chunk.length) {
      const remaining = chunk.slice(lastIndex);
      const openFence = remaining.match(/^([\s\S]*?)```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*)$/);
      if (openFence) {
        if (openFence[1]) {
          segments.push({
            type: 'markdown',
            value: openFence[1],
            key: `md-${segIdx++}`,
          });
        }
        segments.push({
          type: 'code',
          language: openFence[2] || 'text',
          value: openFence[3],
          isStreaming,
          key: `code-${segIdx++}`,
        });
      } else {
        segments.push({
          type: 'markdown',
          value: remaining,
          key: `md-${segIdx++}`,
        });
      }
    }
  }

  let codeBlockOrdinal = 0;

  return (
    <div className="md-root">
      {segments.map((seg) => {
        if (seg.type === 'think') {
          return (
            <ThinkingBlock
              key={seg.key}
              text={seg.value}
              isStreaming={seg.isStreaming}
            />
          );
        }
        if (seg.type !== 'code') {
          return (
            <React.Fragment key={seg.key}>
              {renderMarkdownBlocks(seg.value, seg.key)}
            </React.Fragment>
          );
        }
        const artifactId = `art-${msgIndex}-${codeBlockOrdinal++}`;
        const langLower = String(seg.language || '').toLowerCase();
        const openThisArtifact = onOpenWorkspace
          ? () =>
              onOpenWorkspace({
                id: artifactId,
                msgIndex,
                kind:
                  langLower === 'html' || langLower === 'htm' || langLower === 'svg'
                    ? 'web'
                    : langLower === 'document' || langLower === 'doc-file'
                      ? 'document'
                      : langLower === 'mermaid'
                        ? 'mermaid'
                        : langLower === 'chart'
                          ? 'chart'
                          : 'code',
                lang: langLower || 'text',
                code: seg.value,
                title: `Snippet (${langLower || 'text'})`,
                subtitle: (langLower || 'text').toUpperCase(),
                isStreaming: seg.isStreaming,
                attachedImages,
              })
          : null;

        if (langLower === 'document' || langLower === 'doc-file') {
          return (
            <DocumentCard
              key={seg.key}
              raw={seg.value}
              isStreaming={seg.isStreaming}
              renderPreview={(docBody) => renderMarkdownBlocks(docBody, `${seg.key}-prev`)}
              onOpenWorkspace={openThisArtifact}
            />
          );
        }
        if (langLower === 'mermaid') {
          if (onOpenWorkspace) {
            return (
              <VisualArtifactCard
                key={seg.key}
                kind="mermaid"
                title="Diagram Alur"
                badge="MERMAID"
                isStreaming={seg.isStreaming}
                lineCount={seg.value ? seg.value.split('\n').length : 0}
                isActiveArtifact={activeArtifactId === artifactId}
                onOpenWorkspace={openThisArtifact}
              >
                <MermaidDiagram
                  code={seg.value}
                  isStreaming={seg.isStreaming}
                  onOpenWorkspace={openThisArtifact}
                />
              </VisualArtifactCard>
            );
          }
          return (
            <MermaidDiagram
              key={seg.key}
              code={seg.value}
              isStreaming={seg.isStreaming}
            />
          );
        }
        if (langLower === 'chart' && !seg.isStreaming) {
          const chartSpec = parseChartJsonSpec(seg.value);
          if (chartSpec) {
            if (onOpenWorkspace) {
              return (
                <VisualArtifactCard
                  key={seg.key}
                  kind="chart"
                  title={chartSpec.title || 'Grafik Data'}
                  badge="CHART"
                  isStreaming={false}
                  lineCount={seg.value ? seg.value.split('\n').length : 0}
                  isActiveArtifact={activeArtifactId === artifactId}
                  onOpenWorkspace={openThisArtifact}
                >
                  <InteractiveChart
                    spec={chartSpec}
                    onOpenWorkspace={openThisArtifact}
                  />
                </VisualArtifactCard>
              );
            }
            return (
              <InteractiveChart
                key={seg.key}
                spec={chartSpec}
              />
            );
          }
        }
        return (
          <CodeBlock
            key={seg.key}
            language={seg.language}
            code={seg.value}
            isStreaming={seg.isStreaming}
            attachedImages={attachedImages}
            onOpenWorkspace={openThisArtifact}
            isActiveArtifact={activeArtifactId === artifactId}
          />
        );
      })}
    </div>
  );
}

