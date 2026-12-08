import { parseDocumentBlock } from './documentExport';

const LANG_EXTENSIONS = {
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  python: 'py',
  py: 'py',
  html: 'html',
  htm: 'html',
  svg: 'svg',
  css: 'css',
  scss: 'scss',
  json: 'json',
  sql: 'sql',
  bash: 'sh',
  sh: 'sh',
  shell: 'sh',
  yaml: 'yml',
  yml: 'yml',
  xml: 'xml',
  markdown: 'md',
  md: 'md',
  java: 'java',
  go: 'go',
  rust: 'rs',
  rs: 'rs',
  php: 'php',
  ruby: 'rb',
  rb: 'rb',
  c: 'c',
  cpp: 'cpp',
  csharp: 'cs',
  cs: 'cs',
  txt: 'txt',
  text: 'txt',
};

export function getCodeExtension(lang) {
  const cleaned = String(lang || '').trim().toLowerCase();
  return LANG_EXTENSIONS[cleaned] || (cleaned && /^[a-z0-9]{1,8}$/.test(cleaned) ? cleaned : 'txt');
}

function extractHtmlTitle(code) {
  const m = String(code || '').match(/<title[^>]*>([^<]+)<\/title>/i);
  if (m && m[1]?.trim()) {
    return m[1].trim().slice(0, 60);
  }
  return '';
}

function extractCodeTitle(lang, code) {
  const firstLines = String(code || '').split('\n').slice(0, 5);
  for (const line of firstLines) {
    const fileHint = line.match(/(?:file|filename)\s*[:=]\s*([^\s*]+)/i);
    if (fileHint && fileHint[1]) return fileHint[1].trim().slice(0, 48);
  }
  const labelMap = {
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
  return labelMap[key] || `Kode ${(lang || 'text').toUpperCase()}`;
}

function resolveAttachedImagesForArtifact(code, attachedImages = []) {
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

export function buildArtifactPreviewHtml(code, lang, attachedImages = []) {
  const hydrated = resolveAttachedImagesForArtifact(code, attachedImages);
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

export function isWorkspaceArtifactLang() {
  return true;
}

/**
 * Extract all renderable workspace artifacts (Web HTML/SVG, Documents, Diagrams, Charts, and Code files)
 * across conversation messages, preserving order and resolving attached images up to each message.
 */
export function extractArtifactsFromMessages(messages = [], isLoading = false) {
  const artifacts = [];
  const allMessages = Array.isArray(messages) ? messages : [];

  allMessages.forEach((msg, msgIndex) => {
    if (msg?.role !== 'assistant' || !msg?.content) return;
    const isLastMsgStreaming = Boolean(isLoading && msgIndex === allMessages.length - 1);

    const attachedImages = allMessages
      .slice(0, msgIndex)
      .filter((m) => m?.role === 'user' && Array.isArray(m.attachments))
      .flatMap((m) => m.attachments)
      .filter((att) => att?.kind === 'image' && att?.dataUrl);

    const cleaned = String(msg.content || '')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/<think>[\s\S]*$/g, '');

    const blocks = [];
    const fenceRegex = /```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = fenceRegex.exec(cleaned)) !== null) {
      blocks.push({
        lang: String(match[1] || 'text').trim().toLowerCase(),
        code: match[2].replace(/\n$/, ''),
        streaming: false,
      });
      lastIndex = fenceRegex.lastIndex;
    }

    if (lastIndex < cleaned.length) {
      const remaining = cleaned.slice(lastIndex);
      const openFence = remaining.match(/```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*)$/);
      if (openFence) {
        blocks.push({
          lang: String(openFence[1] || 'text').trim().toLowerCase(),
          code: openFence[2],
          streaming: isLastMsgStreaming,
        });
      }
    }

    blocks.forEach((blk, blockIdx) => {
      const id = `art-${msgIndex}-${blockIdx}`;
      let kind = 'code';
      let title = extractCodeTitle(blk.lang, blk.code);
      let subtitle = (blk.lang || 'text').toUpperCase();

      if (blk.lang === 'html' || blk.lang === 'htm') {
        kind = 'web';
        title = extractHtmlTitle(blk.code) || 'Preview Website';
        subtitle = 'HTML / Web App';
      } else if (blk.lang === 'svg') {
        kind = 'web';
        title = 'Grafik Vektor SVG';
        subtitle = 'SVG';
      } else if (blk.lang === 'document' || blk.lang === 'doc-file') {
        kind = 'document';
        const parsed = parseDocumentBlock(blk.code);
        title = parsed.title || parsed.filename || 'Dokumen';
        subtitle = parsed.format.toUpperCase();
      } else if (blk.lang === 'mermaid') {
        kind = 'mermaid';
        title = 'Diagram Alur';
        subtitle = 'Mermaid Diagram';
      } else if (blk.lang === 'chart') {
        kind = 'chart';
        try {
          const parsed = JSON.parse(blk.code);
          title = parsed?.title || 'Grafik Data';
        } catch {
          title = 'Grafik Data';
        }
        subtitle = 'Chart';
      }

      artifacts.push({
        id,
        msgIndex,
        blockIdx,
        kind,
        lang: blk.lang || 'text',
        code: blk.code,
        title,
        subtitle,
        isStreaming: blk.streaming,
        attachedImages,
      });
    });
  });

  return artifacts;
}
