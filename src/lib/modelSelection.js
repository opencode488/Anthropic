const KNOWN_INTERNAL_PREFIXES = /^(?:ag|cx|ngodeai|howtofix|moonmatch|oc|mmf)\//i;

const TOKEN_LABELS = {
  gpt: 'GPT',
  oss: 'OSS',
  glm: 'GLM',
  vl: 'VL',
  deepseek: 'DeepSeek',
  xhigh: 'XHigh',
};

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
