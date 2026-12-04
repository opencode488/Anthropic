export const BUILTIN_PROMPT_TEMPLATES = [
  {
    id: 'builtin-excel',
    label: 'Analisis Data Excel / Absensi',
    prompt:
      'Tolong analisis file data terlampir secara mendetail, buatkan ringkasan statistik penting, temukan anomali/pola menarik, lalu siapkan laporan dalam bentuk tabel rapi dan grafik.',
  },
  {
    id: 'builtin-web',
    label: 'Landing Page Modern (HTML/CSS/JS)',
    prompt:
      'Buatkan website landing page modern dan responsif lengkap dalam satu kode HTML/CSS/JS dengan tipografi bersih, animasi halus, dan tampilan mobile yang rapi untuk ',
  },
  {
    id: 'builtin-report',
    label: 'Laporan & Proposal Profesional (DOCX/PDF)',
    prompt:
      'Buatkan dokumen proposal/laporan terstruktur dan siap cetak (format PDF/Word) lengkap dengan ringkasan eksekutif, poin penting, dan tabel rincian mengenai ',
  },
  {
    id: 'builtin-debug',
    label: 'Review & Perbaiki Bug Kode',
    prompt:
      'Review kode berikut, temukan potensi bug, masalah performa, atau celah keamanan, lalu berikan versi perbaikan lengkap yang bersih: ',
  },
  {
    id: 'builtin-diagram',
    label: 'Diagram Alur / Arsitektur (Mermaid)',
    prompt:
      'Buatkan diagram alur sistem (menggunakan blok ```mermaid) lengkap dengan penjelasan langkah demi langkah untuk ',
  },
];

const TEMPLATE_STORAGE_KEY = 'agent_ai_prompt_templates_v1';

export function loadCustomPromptTemplates() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t) => t && typeof t.label === 'string' && typeof t.prompt === 'string')
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveCustomPromptTemplates(list) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify((list || []).slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

