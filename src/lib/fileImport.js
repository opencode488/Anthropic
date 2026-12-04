const OFFICE_EXTENSIONS = new Set(['docx', 'xlsx', 'xls']);

const OFFICE_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

export function getFileExtension(name = '') {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

export function isOfficeFile(file) {
  if (!file) return false;
  const ext = getFileExtension(file.name);
  if (OFFICE_EXTENSIONS.has(ext)) return true;
  return OFFICE_MIME_TYPES.has(file.type);
}

function truncateText(text, maxChars) {
  const cleaned = String(text || '').trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars)}\n\n[Truncated at ${maxChars} characters]`;
}

function formatCellValue(cell) {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    return cell.toISOString().slice(0, 10);
  }
  return String(cell).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

function sheetRowsToMarkdown(sheetName, rows) {
  const cleanRows = (rows || [])
    .map((row) => (Array.isArray(row) ? row.map(formatCellValue) : []))
    .filter((row) => row.some((cell) => cell !== ''));

  if (cleanRows.length === 0) {
    return `### Sheet: ${sheetName}\n(Kosong)`;
  }

  const colCount = Math.max(...cleanRows.map((r) => r.length), 1);
  const padRow = (row) => {
    const out = [];
    for (let i = 0; i < colCount; i += 1) {
      out.push(row[i] || '');
    }
    return out;
  };

  const header = padRow(cleanRows[0]);
  const lines = [
    `### Sheet: ${sheetName} (${cleanRows.length} baris)`,
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
  ];

  for (let r = 1; r < cleanRows.length; r += 1) {
    lines.push(`| ${padRow(cleanRows[r]).join(' | ')} |`);
  }

  return lines.join('\n');
}

async function parseDocxToText(file) {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default || mammothMod;
  const arrayBuffer = await file.arrayBuffer();
  const inputOptions =
    typeof window === 'undefined' && typeof Buffer !== 'undefined'
      ? { arrayBuffer, buffer: Buffer.from(arrayBuffer) }
      : { arrayBuffer };
  const result = await mammoth.extractRawText(inputOptions);
  const text = String(result?.value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!text) {
    throw new Error(`Dokumen Word "${file.name}" kosong atau tidak berisi teks yang dapat dibaca.`);
  }

  return `[Word Document: ${file.name}]\n\n${text}`;
}

async function parseExcelToText(file) {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  let sheets;
  try {
    sheets = await readXlsxFile(file);
  } catch (err) {
    const ext = getFileExtension(file.name);
    if (ext === 'xls') {
      throw new Error(
        `Format .xls lama ("${file.name}") tidak didukung langsung. Simpan sebagai .xlsx atau .csv lalu unggah ulang.`
      );
    }
    throw new Error(err?.message || `Gagal membaca file Excel "${file.name}".`);
  }

  const normalizedSheets = Array.isArray(sheets)
    ? sheets.map((item, idx) =>
        item && Array.isArray(item.data)
          ? { sheet: item.sheet || `Sheet${idx + 1}`, data: item.data }
          : { sheet: `Sheet${idx + 1}`, data: Array.isArray(item) ? item : [] }
      )
    : [];

  if (normalizedSheets.length === 0) {
    throw new Error(`File Excel "${file.name}" tidak memiliki sheet yang dapat dibaca.`);
  }

  const sections = normalizedSheets.map((s) => sheetRowsToMarkdown(s.sheet, s.data));
  return `[Excel Workbook: ${file.name}]\n\n${sections.join('\n\n')}`;
}

/**
 * Parse .docx or .xlsx/.xls File in browser memory into compact structured text for LLM context.
 */
export async function parseOfficeFileToText(file, maxChars = 40000) {
  const ext = getFileExtension(file?.name);
  if (ext === 'docx') {
    return truncateText(await parseDocxToText(file), maxChars);
  }
  if (ext === 'xlsx' || ext === 'xls') {
    return truncateText(await parseExcelToText(file), maxChars);
  }
  throw new Error(`Tipe file tidak didukung: ${file?.name || 'unknown'}`);
}

