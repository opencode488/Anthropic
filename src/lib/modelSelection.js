const KNOWN_INTERNAL_PREFIXES = /^(?:ag|cx|ngodeai|howtofix|moonmatch|oc|mmf)\//i;

const TOKEN_LABELS = {
  gpt: 'GPT',
  oss: 'OSS',
  glm: 'GLM',
  vl: 'VL',
  deepseek: 'DeepSeek',
  xhigh: 'Extra High',
};

const EFFORT_TIERS = [
  { key: 'default', label: 'Default', order: 0 },
  { key: 'low', label: 'Low', order: 1 },
  { key: 'medium', label: 'Medium', order: 2 },
  { key: 'high', label: 'High', order: 3 },
  { key: 'xhigh', label: 'Extra High', order: 4 },
  { key: 'max', label: 'Max', order: 5 },
  { key: 'fast', label: 'Fast', order: 6 },
  { key: '1m', label: '1M', order: 7 },
  { key: 'review', label: 'Review', order: 8 },
];
const EFFORT_MAP = Object.fromEntries(EFFORT_TIERS.map((t) => [t.key, t]));
const VARIANT_SUFFIX_RE = /(?:-|\b|(?=\[))(?:(low|medium|high|xhigh|max|fast|review)|\[(1m)\])$/i;

/**
 * Split a model ID into its base model ID and variant tier
 * (-low, -medium, -high, -xhigh, -max, -fast, -review, [1m]).
 */
export function parseModelEffort(modelId) {
  const id = String(modelId || '').trim();
  const match = id.match(VARIANT_SUFFIX_RE);
  if (!match) {
    return { baseId: id, tierKey: 'default', tier: EFFORT_MAP.default };
  }
  const tierKey = (match[1] || match[2] || '').toLowerCase();
  const baseId = id.slice(0, -match[0].length);
  return {
    baseId,
    tierKey,
    tier: EFFORT_MAP[tierKey] || EFFORT_MAP.default,
  };
}

/**
 * Group models that share effort/context variants into a single entry with ordered variants.
 */
export function groupModelsByEffort(models = []) {
  const groups = new Map();
  for (const model of models) {
    const { baseId, tierKey, tier } = parseModelEffort(model.id);
    if (!groups.has(baseId)) {
      groups.set(baseId, {
        baseId,
        variants: [],
      });
    }
    groups.get(baseId).variants.push({
      ...model,
      tierKey,
      tierLabel: tier.label,
      tierOrder: tier.order,
    });
  }

  return Array.from(groups.values()).map((group) => {
    const sortedVariants = [...group.variants].sort(
      (a, b) => a.tierOrder - b.tierOrder
    );
    const hasMultipleEfforts = sortedVariants.length > 1;
    const defaultVariant =
      sortedVariants.find((v) => v.tierKey === 'default') || sortedVariants[0];
    const baseName = hasMultipleEfforts
      ? formatModelDisplayName(group.baseId)
      : defaultVariant?.name || formatModelDisplayName(defaultVariant?.id || group.baseId);
    return {
      baseId: group.baseId,
      baseName,
      variants: sortedVariants,
      defaultModelId: defaultVariant?.id || group.baseId,
      hasMultipleEfforts,
    };
  });
}

/**
 * Convert raw gateway model IDs (e.g. "ag/claude-sonnet-4-6") into clean display names.
 */
export function formatModelDisplayName(modelId) {
  if (!modelId) return '';

  let cleaned = String(modelId).trim();
  while (KNOWN_INTERNAL_PREFIXES.test(cleaned)) {
    cleaned = cleaned.replace(KNOWN_INTERNAL_PREFIXES, '');
  }

  cleaned = cleaned.replace(/:free$/i, '').replace(/\[(\d+m)\]/gi, ' ($1)');
  cleaned = cleaned.replace(/\bgpt-(\d)/gi, 'GPT-$1');
  cleaned = cleaned.replace(/(\d+)-(\d+)/g, '$1.$2');

  return cleaned
    .split('-')
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (TOKEN_LABELS[lower]) return TOKEN_LABELS[lower];
      if (/^\d+b$/i.test(part)) return part.toUpperCase();
      if (/^v\d/i.test(part)) return `V${part.slice(1)}`;
      if (/^[a-z]/.test(part)) return part.charAt(0).toUpperCase() + part.slice(1);
      return part;
    })
    .join(' ')
    .replace(/\s+\(/g, ' (')
    .trim();
}

/**
 * Short human-friendly description for each model family shown in the model selector.
 */
export function getModelDescription(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (id.includes('gemini-4-hydrogen')) {
    return 'Multimodal super cepat & penalaran kuat';
  }
  if (id.includes('codex')) {
    return 'Spesialis review kode & arsitektur software';
  }
  if (id.includes('gpt-6')) {
    return 'Model generasi terbaru serba bisa & akurat';
  }
  if (id.includes('gpt-5.6-terra')) {
    return 'Penalaran mendalam untuk analisis & coding';
  }
  if (id.includes('gpt-5.6-luna')) {
    return 'Model cepat & seimbang untuk tugas harian';
  }
  if (id.includes('gpt-reserve')) {
    return 'Model cadangan stabil untuk berbagai kebutuhan';
  }
  if (id.includes('deepseek')) {
    return 'Penalaran tajam, jago coding & logika';
  }
  if (id.includes('glm')) {
    return 'Respons cepat & ringan untuk chat harian';
  }
  if (id.includes('ernie')) {
    return 'Model ringan untuk ringkasan & penulisan';
  }
  if (id.includes('nemotron-3.5-super-vl')) {
    return 'Analisis gambar & teks berkapasitas besar';
  }
  if (id.includes('nemotron')) {
    return 'Respon kilat & efisien untuk tugas umum';
  }
  return 'Asisten AI serba bisa';
}

export const MEMBER_PROVIDER = 'anthropic';
export const MEMBER_MODEL_ID = 'claude-opus-5.5';
export const MEMBER_MODEL_NAME = 'Claude Opus 5.5';

export function getMemberModelsPayload() {
  return {
    providers: {
      [MEMBER_PROVIDER]: {
        available: true,
        models: [
          {
            id: MEMBER_MODEL_ID,
            name: MEMBER_MODEL_NAME,
            provider: 'Anthropic',
            available: true,
          },
        ],
        error: null,
      },
    },
  };
}

/**
 * Derive initial { provider, model } selection from /api/models payload.
 */
export function resolveInitialSelection(modelsData) {
  if (!modelsData?.providers) {
    return { provider: '', model: '' };
  }
  const providers = Object.keys(modelsData.providers).filter(
    (k) => modelsData.providers[k]?.available
  );
  if (providers.length === 0) {
    return { provider: '', model: '' };
  }
  const provider = providers[0];
  const models = modelsData.providers[provider]?.models || [];
  return {
    provider,
    model: models.length > 0 ? models[0].id : '',
  };
}
