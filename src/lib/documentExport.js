const VALID_FORMATS = new Set([
  'pdf',
  'docx',
  'doc',
  'xlsx',
  'csv',
  'md',
  'txt',
  'html',
  'json',
]);

const FORMAT_ALIASES = {
  word: 'docx',
  msword: 'doc',
  markdown: 'md',
  text: 'txt',
  plaintext: 'txt',
  excel: 'xlsx',
  xls: 'xlsx',
  spreadsheet: 'xlsx',
  htm: 'html',
};

export const SUPPORTED_EXPORT_FORMATS = [
  { id: 'pdf', label: 'PDF' },
  { id: 'docx', label: 'DOCX' },
  { id: 'doc', label: 'DOC' },
  { id: 'xlsx', label: 'XLSX' },
  { id: 'csv', label: 'CSV' },
  { id: 'html', label: 'HTML' },
  { id: 'md', label: 'MD' },
  { id: 'txt', label: 'TXT' },
  { id: 'json', label: 'JSON' },
];

export function normalizeDocFormat(rawFormat, filename = '') {
  const cleaned = String(rawFormat || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  const mapped = FORMAT_ALIASES[cleaned] || cleaned;
  if (VALID_FORMATS.has(mapped)) return mapped;

  const extMatch = String(filename || '')
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  if (extMatch) {
    const ext = FORMAT_ALIASES[extMatch[1]] || extMatch[1];
    if (VALID_FORMATS.has(ext)) return ext;
  }

  return 'pdf';
}

export function sanitizeDocFilename(rawFilename, format, fallbackTitle = 'document') {
  const base = String(rawFilename || fallbackTitle || 'document')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'document';

  const withoutExt = base.replace(/\.[a-z0-9]{1,8}$/i, '') || 'document';
  return `${withoutExt}.${format}`;
}

export function replaceFilenameExtension(filename, nextFormat) {
  const base = String(filename || 'document').replace(/\.[a-z0-9]{1,8}$/i, '');
  return `${base || 'document'}.${nextFormat}`;
}

/**
 * Parse a fenced ```document block from either frontmatter (`filename: ...\n---\nbody`)
 * or JSON (`{ filename, format, title, content }`).
 */
export function parseDocumentBlock(raw) {
  const text = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!text) {
    return {
      filename: 'document.pdf',
      format: 'pdf',
      title: 'Document',
      content: '',
    };
  }

  // Fallback for JSON-formatted document blocks
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const format = normalizeDocFormat(parsed.format, parsed.filename);
        const title = String(parsed.title || parsed.filename || 'Document').trim();
        const filename = sanitizeDocFilename(parsed.filename, format, title);
        return {
          filename,
          format,
          title,
          content: String(parsed.content || ''),
        };
      }
    } catch {
      // Fall through to frontmatter/text parser
    }
  }

  const lines = text.split('\n');
  const sepIdx = lines.findIndex((line) => line.trim() === '---');

  let rawFilename = '';
  let rawFormat = '';
  let rawTitle = '';
  let body = text;

  if (sepIdx !== -1 && sepIdx <= 8) {
    const headerLines = lines.slice(0, sepIdx);
    for (const line of headerLines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      const val = line.slice(colonIdx + 1).trim();
      if (key === 'filename' || key === 'file' || key === 'name') {
        rawFilename = val;
      } else if (key === 'format' || key === 'type' || key === 'ext') {
        rawFormat = val;
      } else if (key === 'title') {
        rawTitle = val;
      }
    }
    body = lines.slice(sepIdx + 1).join('\n').trim();
  }

  const format = normalizeDocFormat(rawFormat, rawFilename);
  const title =
    rawTitle ||
    rawFilename.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ') ||
    'Document';
  const filename = sanitizeDocFilename(rawFilename, format, title);

  return {
    filename,
    format,
    title,
    content: body,
  };
}

function isTableDivider(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function parseTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Parse Markdown text into structured nodes shared across PDF, DOCX, and HTML exporters.
 */
function parseMarkdownNodes(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const nodes = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      nodes.push({ type: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      nodes.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      nodes.push({ type: 'table', headers, rows });
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      nodes.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      nodes.push({
        type: 'bullet',
        text: line.replace(/^\s*[-*•]\s+/, '').trim(),
      });
      i += 1;
      continue;
    }

    const orderedMatch = line.match(/^\s*(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      nodes.push({
        type: 'ordered',
        index: orderedMatch[1],
        text: orderedMatch[2].trim(),
      });
      i += 1;
      continue;
    }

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
      paraLines.push(lines[i].trim());
      i += 1;
    }
    nodes.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return nodes;
}

function parseInlineRuns(text) {
  const runs = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index), style: 'plain' });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), style: 'bold' });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), style: 'code' });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ text: token.slice(1, -1), style: 'italic' });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex), style: 'plain' });
  }
  return runs;
}

function stripInlineMarkdown(text) {
  return String(text || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

function sanitizePdfText(text) {
  return stripInlineMarkdown(text)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
}

async function generatePdfBlob({ title, content }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (neededHeight) => {
    if (y + neededHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const writeWrapped = (rawText, { fontSize = 10.5, bold = false, indent = 0, color = [30, 30, 30], gapAfter = 8 } = {}) => {
    const clean = sanitizePdfText(rawText);
    if (!clean) return;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const lineHeight = fontSize * 1.45;
    const wrapped = doc.splitTextToSize(clean, maxWidth - indent);
    for (const line of wrapped) {
      ensureSpace(lineHeight);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += gapAfter;
  };

  const nodes = parseMarkdownNodes(content);
  const hasTopHeading = nodes[0]?.type === 'heading' && nodes[0]?.level === 1;
  if (title && !hasTopHeading) {
    writeWrapped(title, { fontSize: 18, bold: true, color: [17, 24, 39], gapAfter: 12 });
    doc.setDrawColor(215, 218, 222);
    doc.line(margin, y - 4, pageWidth - margin, y - 4);
    y += 10;
  }

  for (const node of nodes) {
    if (node.type === 'heading') {
      const sizes = { 1: 17, 2: 14, 3: 12, 4: 11 };
      y += 4;
      writeWrapped(node.text, {
        fontSize: sizes[node.level] || 12,
        bold: true,
        color: [17, 24, 39],
        gapAfter: 6,
      });
    } else if (node.type === 'hr') {
      ensureSpace(14);
      doc.setDrawColor(210, 214, 220);
      doc.line(margin, y, pageWidth - margin, y);
      y += 12;
    } else if (node.type === 'bullet') {
      writeWrapped(`* ${node.text}`, { indent: 12, gapAfter: 4 });
    } else if (node.type === 'ordered') {
      writeWrapped(`${node.index}. ${node.text}`, { indent: 12, gapAfter: 4 });
    } else if (node.type === 'blockquote') {
      writeWrapped(node.text, { indent: 14, color: [85, 90, 100], gapAfter: 8 });
    } else if (node.type === 'table') {
      const colCount = Math.max(1, node.headers.length);
      const colWidth = maxWidth / colCount;
      const allRows = [node.headers, ...node.rows];

      for (let r = 0; r < allRows.length; r++) {
        const row = allRows[r];
        const isHeader = r === 0;
        doc.setFont('helvetica', isHeader ? 'bold' : 'normal');
        doc.setFontSize(9.5);
        const cellLines = row.slice(0, colCount).map((cell) =>
          doc.splitTextToSize(sanitizePdfText(cell || ''), colWidth - 10)
        );
        const maxLines = Math.max(1, ...cellLines.map((cl) => cl.length));
        const rowHeight = maxLines * 13 + 10;
        ensureSpace(rowHeight);

        if (isHeader) {
          doc.setFillColor(240, 242, 245);
          doc.rect(margin, y - 10, maxWidth, rowHeight, 'F');
        }
        doc.setDrawColor(210, 214, 220);
        doc.rect(margin, y - 10, maxWidth, rowHeight, 'S');

        doc.setTextColor(25, 25, 25);
        for (let c = 0; c < colCount; c++) {
          const lines = cellLines[c] || [''];
          lines.forEach((ln, li) => {
            doc.text(ln, margin + c * colWidth + 5, y + li * 13);
          });
        }
        y += rowHeight;
      }
      y += 8;
    } else {
      writeWrapped(node.text, { gapAfter: 8 });
    }
  }

  return doc.output('blob');
}

async function generateDocxBlob({ title, content }) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
  } = await import('docx');

  const buildRuns = (text, defaultBold = false) =>
    parseInlineRuns(text).map(
      (r) =>
        new TextRun({
          text: r.text,
          bold: defaultBold || r.style === 'bold',
          italics: r.style === 'italic',
          font: r.style === 'code' ? 'Courier New' : 'Calibri',
          size: 22,
        })
    );

  const headingLevels = {
    1: HeadingLevel.HEADING_1,
    2: HeadingLevel.HEADING_2,
    3: HeadingLevel.HEADING_3,
    4: HeadingLevel.HEADING_4,
  };

  const children = [];
  const nodes = parseMarkdownNodes(content);
  const hasTopHeading = nodes[0]?.type === 'heading' && nodes[0]?.level === 1;
  if (title && !hasTopHeading) {
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 200 },
      })
    );
  }

  for (const node of nodes) {
    if (node.type === 'heading') {
      children.push(
        new Paragraph({
          heading: headingLevels[node.level] || HeadingLevel.HEADING_2,
          children: [new TextRun({ text: stripInlineMarkdown(node.text), bold: true })],
          spacing: { before: 160, after: 100 },
        })
      );
    } else if (node.type === 'bullet') {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: buildRuns(node.text),
          spacing: { after: 80 },
        })
      );
    } else if (node.type === 'ordered') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${node.index}. `, bold: true, size: 22 }),
            ...buildRuns(node.text),
          ],
          indent: { left: 360 },
          spacing: { after: 80 },
        })
      );
    } else if (node.type === 'blockquote') {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: stripInlineMarkdown(node.text), italics: true, size: 22 })],
          indent: { left: 400 },
          spacing: { after: 120 },
        })
      );
    } else if (node.type === 'hr') {
      children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else if (node.type === 'table') {
      const colCount = Math.max(1, node.headers.length);
      const makeRow = (cells, isHeader) =>
        new TableRow({
          children: Array.from({ length: colCount }, (_, idx) =>
            new TableCell({
              width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  children: buildRuns(cells[idx] || '', isHeader),
                }),
              ],
            })
          ),
        });
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            makeRow(node.headers, true),
            ...node.rows.map((r) => makeRow(r, false)),
          ],
        })
      );
      children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else {
      children.push(
        new Paragraph({
          children: buildRuns(node.text),
          spacing: { after: 140 },
        })
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });
  return Packer.toBlob(doc);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtmlBody(title, content) {
  const nodes = parseMarkdownNodes(content);
  const parts = [];
  const hasTopHeading = nodes[0]?.type === 'heading' && nodes[0]?.level === 1;
  if (title && !hasTopHeading) {
    parts.push(`<h1>${escapeHtml(title)}</h1>`);
  }

  const formatRuns = (txt) =>
    parseInlineRuns(txt)
      .map((r) => {
        const safe = escapeHtml(r.text);
        if (r.style === 'bold') return `<strong>${safe}</strong>`;
        if (r.style === 'italic') return `<em>${safe}</em>`;
        if (r.style === 'code') return `<code>${safe}</code>`;
        return safe;
      })
      .join('');

  for (const node of nodes) {
    if (node.type === 'heading') {
      parts.push(`<h${node.level}>${formatRuns(node.text)}</h${node.level}>`);
    } else if (node.type === 'hr') {
      parts.push('<hr />');
    } else if (node.type === 'bullet') {
      parts.push(`<ul><li>${formatRuns(node.text)}</li></ul>`);
    } else if (node.type === 'ordered') {
      parts.push(`<p>${escapeHtml(node.index)}. ${formatRuns(node.text)}</p>`);
    } else if (node.type === 'blockquote') {
      parts.push(`<blockquote>${formatRuns(node.text)}</blockquote>`);
    } else if (node.type === 'table') {
      const ths = node.headers.map((h) => `<th>${formatRuns(h)}</th>`).join('');
      const trs = node.rows
        .map((r) => `<tr>${node.headers.map((_, ci) => `<td>${formatRuns(r[ci] || '')}</td>`).join('')}</tr>`)
        .join('');
      parts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
    } else {
      parts.push(`<p>${formatRuns(node.text)}</p>`);
    }
  }

  return parts.join('\n');
}

function generateHtmlBlob({ title, content, wordCompat = false }) {
  const trimmed = String(content || '').trim();
  if (!wordCompat && (/^<!doctype/i.test(trimmed) || /^<html[\s>]/i.test(trimmed))) {
    return new Blob([trimmed], { type: 'text/html;charset=utf-8' });
  }

  const body = renderHtmlBody(title, content);
  const ns = wordCompat
    ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'
    : '';
  const html = `<!DOCTYPE html>
<html${ns}>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title || 'Document')}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 800px; margin: 36px auto; padding: 0 20px; color: #1f2937; line-height: 1.6; }
  h1, h2, h3 { color: #111827; margin-top: 1.2em; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; }
  th { background: #f3f4f6; }
  blockquote { border-left: 3px solid #9ca3af; padding-left: 12px; color: #4b5563; margin-left: 0; }
  code { background: #f3f4f6; padding: 2px 5px; border-radius: 4px; font-size: 0.9em; }
</style>
</head>
<body>
${body}
</body>
</html>`;

  return new Blob([html], {
    type: wordCompat ? 'application/msword;charset=utf-8' : 'text/html;charset=utf-8',
  });
}

function generateCsvBlob({ content }) {
  const nodes = parseMarkdownNodes(content);
  const tableNode = nodes.find((n) => n.type === 'table');

  const escapeCsvCell = (val) => {
    const clean = stripInlineMarkdown(val || '');
    if (/[",\n\r]/.test(clean)) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };

  let csvText = String(content || '').trim();
  if (tableNode) {
    const allRows = [tableNode.headers, ...tableNode.rows];
    csvText = allRows
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');
  }

  return new Blob([`\uFEFF${csvText}`], { type: 'text/csv;charset=utf-8' });
}

function generateJsonBlob({ title, content }) {
  const trimmed = String(content || '').trim();
  try {
    const parsed = JSON.parse(trimmed);
    return new Blob([JSON.stringify(parsed, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
  } catch {
    return new Blob([JSON.stringify({ title, content }, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
  }
}

function parseCsvRows(text) {
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;
  const input = String(text || '').replace(/\r\n/g, '\n');

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  currentRow.push(currentCell.trim());
  if (currentRow.some((c) => c !== '')) rows.push(currentRow);
  return rows;
}

function toExcelCell(rawValue, isHeader = false) {
  const clean = stripInlineMarkdown(String(rawValue ?? '')).trim();
  const baseBorder = {
    borderColor: isHeader ? '#D1D5DB' : '#E5E7EB',
    borderStyle: 'thin',
    wrap: true,
    alignVertical: isHeader ? 'center' : 'top',
  };

  if (isHeader) {
    return {
      value: clean,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#F3F4F6',
      textColor: '#111827',
      ...baseBorder,
    };
  }

  // Excel formula support (e.g. =SUM(B2:B10), =AVERAGE(C2:C10))
  if (/^=[A-Za-z_][A-Za-z0-9_.]*\(/.test(clean) || /^=[A-Z]+\d+/.test(clean)) {
    return {
      value: clean,
      type: 'Formula',
      ...baseBorder,
    };
  }

  // Percentage values (e.g. 85% or 12.5%)
  const pctMatch = clean.match(/^(-?\d+(?:\.\d+)?)\s*%$/);
  if (pctMatch) {
    const pctNum = Number(pctMatch[1]);
    if (Number.isFinite(pctNum)) {
      return {
        value: pctNum / 100,
        type: Number,
        format: pctMatch[1].includes('.') ? '0.0%' : '0%',
        ...baseBorder,
      };
    }
  }

  // Indonesian Rupiah currency formatting (e.g. Rp 1.500.000 or Rp1500000)
  const rpMatch = clean.match(/^Rp\.?\s*(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:\.\d+)?)$/i);
  if (rpMatch) {
    const normalized = rpMatch[1].includes('.') && !rpMatch[1].includes(',') && /\.\d{3}/.test(rpMatch[1])
      ? rpMatch[1].replace(/\./g, '')
      : rpMatch[1].replace(/\./g, '').replace(',', '.');
    const num = Number(normalized);
    if (Number.isFinite(num) && clean.length <= 22) {
      return {
        value: num,
        type: Number,
        format: '#,##0',
        ...baseBorder,
      };
    }
  }

  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(clean) && clean.length <= 15) {
    const num = Number(clean);
    if (Number.isFinite(num)) {
      return {
        value: num,
        type: Number,
        format: clean.includes('.') ? '#,##0.00' : '#,##0',
        ...baseBorder,
      };
    }
  }
  return { value: clean, type: String, ...baseBorder };
}

function sanitizeSheetName(rawName, usedNames, fallbackIdx) {
  const cleaned = String(rawName || '')
    .replace(/[:\\/?*[\]]+/g, ' ')
    .trim()
    .slice(0, 31) || `Sheet ${fallbackIdx}`;
  let candidate = cleaned;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffixTag = ` ${suffix++}`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - suffixTag.length))}${suffixTag}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

async function generateXlsxBlob({ title, content }) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const nodes = parseMarkdownNodes(content);
  const usedNames = new Set();
  const sheets = [];

  let lastHeading = title || 'Sheet 1';
  nodes.forEach((node) => {
    if (node.type === 'heading') {
      lastHeading = node.text;
    } else if (node.type === 'table') {
      const sheetName = sanitizeSheetName(lastHeading, usedNames, sheets.length + 1);
      const colCount = Math.max(
        node.headers.length,
        ...node.rows.map((r) => r.length),
        1
      );
      const colWidths = Array(colCount).fill(14);
      const makeSheetRow = (cells, isHeader) =>
        Array.from({ length: colCount }, (_, ci) => {
          const cellObj = toExcelCell(cells[ci] ?? '', isHeader);
          const len = String(cellObj.value ?? '').length + 4;
          if (len > colWidths[ci]) colWidths[ci] = Math.min(48, len);
          return cellObj;
        });

      sheets.push({
        sheet: sheetName,
        columns: colWidths.map((width) => ({ width })),
        data: [
          makeSheetRow(node.headers, true),
          ...node.rows.map((r) => makeSheetRow(r, false)),
        ],
      });
    }
  });

  if (sheets.length === 0) {
    const trimmed = String(content || '').trim();
    const looksCsv = trimmed.includes(',') && trimmed.includes('\n');
    if (looksCsv) {
      const rows = parseCsvRows(trimmed);
      if (rows.length > 0) {
        const colCount = Math.max(...rows.map((r) => r.length), 1);
        const colWidths = Array(colCount).fill(14);
        const data = rows.map((row, ri) =>
          Array.from({ length: colCount }, (_, ci) => {
            const cellObj = toExcelCell(row[ci] ?? '', ri === 0);
            const len = String(cellObj.value ?? '').length + 4;
            if (len > colWidths[ci]) colWidths[ci] = Math.min(48, len);
            return cellObj;
          })
        );
        sheets.push({
          sheet: sanitizeSheetName(title || 'Data', usedNames, 1),
          columns: colWidths.map((width) => ({ width })),
          data,
        });
      }
    }
  }

  if (sheets.length === 0) {
    const dataRows = [
      [toExcelCell('Section', true), toExcelCell('Content', true)],
      ...(title ? [[toExcelCell('Title'), toExcelCell(title)]] : []),
      ...nodes
        .filter((n) => n.type !== 'hr')
        .map((n) => [
          toExcelCell(n.type === 'heading' ? `H${n.level}` : n.type),
          toExcelCell(n.text || ''),
        ]),
    ];
    sheets.push({
      sheet: sanitizeSheetName(title || 'Document', usedNames, 1),
      columns: [{ width: 16 }, { width: 64 }],
      data: dataRows,
    });
  }

  if (sheets.length === 1) {
    const [only] = sheets;
    return writeXlsxFile(only.data, {
      sheet: only.sheet,
      columns: only.columns,
    }).toBlob();
  }

  return writeXlsxFile(sheets).toBlob();
}

export async function exportDocumentBlob({ title, content, format }) {
  const fmt = normalizeDocFormat(format);
  if (fmt === 'pdf') return generatePdfBlob({ title, content });
  if (fmt === 'docx') return generateDocxBlob({ title, content });
  if (fmt === 'doc') return generateHtmlBlob({ title, content, wordCompat: true });
  if (fmt === 'xlsx') return generateXlsxBlob({ title, content });
  if (fmt === 'csv') return generateCsvBlob({ content });
  if (fmt === 'html') return generateHtmlBlob({ title, content, wordCompat: false });
  if (fmt === 'json') return generateJsonBlob({ title, content });
  if (fmt === 'txt') {
    return new Blob([sanitizePdfText(content)], { type: 'text/plain;charset=utf-8' });
  }
  return new Blob([String(content || '')], { type: 'text/markdown;charset=utf-8' });
}

export async function downloadDocument({ filename, format, title, content }) {
  const fmt = normalizeDocFormat(format, filename);
  const finalName = replaceFilenameExtension(filename || title || 'document', fmt);
  const blob = await exportDocumentBlob({ title, content, format: fmt });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = finalName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatChatTranscriptMarkdown(messages = [], title = 'Percakapan') {
  const safeTitle = String(title || 'Percakapan').trim();
  const lines = [`# ${safeTitle}`, ''];
  (messages || []).forEach((msg) => {
    const roleLabel = msg.role === 'user' ? 'Pengguna' : 'Asisten';
    const body = String(msg.content || '')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/<think>[\s\S]*$/g, '')
      .trim();
    if (!body && (!msg.attachments || msg.attachments.length === 0)) return;
    lines.push(`## ${roleLabel}`);
    if (msg.attachments?.length > 0) {
      const names = msg.attachments.map((a) => a.name).filter(Boolean).join(', ');
      if (names) lines.push(`*Lampiran: ${names}*`);
    }
    if (body) lines.push(body);
    lines.push('');
    lines.push('---');
    lines.push('');
  });
  return lines.join('\n').trim();
}
