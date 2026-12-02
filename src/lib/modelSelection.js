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
];
const EFFORT_MAP = Object.fromEntries(EFFORT_TIERS.map((t) => [t.key, t]));
const EFFORT_SUFFIX_RE = /-(low|medium|high|xhigh)$/i;

/**
 * Split a model ID into its base model ID and effort tier (-low, -medium, -high, -xhigh).
 */
export function parseModelEffort(modelId) {
  const id = String(modelId || '').trim();
  const match = id.match(EFFORT_SUFFIX_RE);
  if (!match) {
    return { baseId: id, tierKey: 'default', tier: EFFORT_MAP.default };
  }
  const tierKey = match[1].toLowerCase();
  return {
    baseId: id.slice(0, -match[0].length),
    tierKey,
    tier: EFFORT_MAP[tierKey] || EFFORT_MAP.default,
  };
}

/**
 * Group models that share effort variants into a single entry with ordered effort levels.
 */
export function groupModelsByEffort(models = []) {
  const groups = new Map();
  for (const model of models) {
    const { baseId, tierKey, tier } = parseModelEffort(model.id);
    if (!groups.has(baseId)) {
      groups.set(baseId, {
        baseId,
        baseName: formatModelDisplayName(baseId),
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
    const defaultVariant =
      sortedVariants.find((v) => v.tierKey === 'default') || sortedVariants[0];
    return {
      ...group,
      variants: sortedVariants,
      defaultModelId: defaultVariant?.id || group.baseId,
      hasMultipleEfforts: sortedVariants.length > 1,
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
