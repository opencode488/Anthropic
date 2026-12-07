import { parseDocumentBlock } from './documentExport';

const ARTIFACT_LANGS = new Set([
  'html',
  'htm',
  'svg',
  'document',
  'doc-file',
  'mermaid',
  'chart',
]);

function extractHtmlTitle(code) {
  const m = String(code || '').match(/<title[^>]*>([^<]+)<\/title>/i);
  if (m && m[1]?.trim()) {
    return m[1].trim().slice(0, 60);
  }
  return '';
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

export function isWorkspaceArtifactLang(lang) {
  return ARTIFACT_LANGS.has(String(lang || '').trim().toLowerCase());
}

/**
 * Extract all renderable workspace artifacts (HTML/SVG, Documents, Mermaid diagrams, Charts)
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

    // Strip thinking blocks so we don't extract internal thought snippets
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
      if (!isWorkspaceArtifactLang(blk.lang)) return;
      const id = `art-${msgIndex}-${blockIdx}`;
      let kind = 'code';
      let title = 'Artifact';
      let subtitle = blk.lang.toUpperCase();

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
        lang: blk.lang,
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
