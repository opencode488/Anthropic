'use client';

import React, { useState, useEffect, useId } from 'react';
import { Copy, Check, Download, Code2, Eye, PanelRightOpen, Loader2 } from 'lucide-react';

/**
 * Dynamically renders fenced ```mermaid diagrams into interactive, theme-aware SVG.
 */
export default function MermaidDiagram({
  code = '',
  isStreaming = false,
  onOpenWorkspace = null,
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [themeNonce, setThemeNonce] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const observer = new MutationObserver(() => {
      setThemeNonce((n) => n + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isStreaming || !code.trim()) return undefined;
    let cancelled = false;

    async function renderDiagram() {
      try {
        const mod = await import('mermaid');
        const mermaid = mod.default || mod;
        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.dataset.theme === 'dark';

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: isDark ? 'dark' : 'default',
          fontFamily: 'inherit',
        });

        const renderId = `mmd-${reactId}-${Date.now()}`;
        const result = await mermaid.render(renderId, code.trim());
        if (!cancelled) {
          setSvg(result?.svg || '');
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setSvg('');
          setError(err?.message || 'Diagram Mermaid tidak valid');
        }
      }
    }

    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, isStreaming, reactId, themeNonce]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'diagram.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="md-code-block md-mermaid-block">
      <div className="md-code-header">
        <span className="md-code-lang">
          mermaid {isStreaming ? '· menyusun diagram...' : 'diagram'}
        </span>
        <div className="md-code-actions">
          {onOpenWorkspace && (
            <button
              type="button"
              className="md-code-copy-btn"
              onClick={onOpenWorkspace}
              title="Buka di Ruang Kerja"
            >
              <PanelRightOpen size={12} />
              <span>Workspace</span>
            </button>
          )}
          {svg && !isStreaming && (
            <>
              <button
                type="button"
                className={`md-code-copy-btn ${!showCode ? 'active' : ''}`}
                onClick={() => setShowCode((prev) => !prev)}
              >
                {showCode ? <Eye size={12} /> : <Code2 size={12} />}
                <span>{showCode ? 'Diagram' : 'Code'}</span>
              </button>
              <button
                type="button"
                className="md-code-copy-btn"
                onClick={handleDownloadSvg}
                title="Download diagram (.svg)"
                aria-label="Download SVG diagram"
              >
                <Download size={12} />
              </button>
            </>
          )}
          <button
            type="button"
            className="md-code-copy-btn"
            onClick={handleCopy}
            aria-label="Copy mermaid code"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {isStreaming ? (
        <div className="md-mermaid-streaming">
          <Loader2 size={15} className="doc-spin" style={{ color: 'var(--accent-coral)' }} />
          <span>Menyusun diagram Mermaid ({code.split('\n').length} baris)...</span>
        </div>
      ) : !showCode && svg ? (
        <div
          className="md-mermaid-canvas"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <>
          {error && !isStreaming && (
            <div className="md-mermaid-error">
              Tidak bisa merender diagram secara visual ({error}). Menampilkan kode sumber:
            </div>
          )}
          <pre className="md-code-pre">
            <code>{code}</code>
          </pre>
        </>
      )}
    </div>
  );
}

