import NodeCache from 'node-cache';
import OpenAIProvider from '../providers/openai/OpenAIProvider.js';
import AnthropicProvider from '../providers/anthropic/AnthropicProvider.js';

const CACHE_KEY = 'available_models';

function getCache() {
  if (!globalThis.__agentAiModelCache) {
    globalThis.__agentAiModelCache = new NodeCache({ stdTTL: 300 });
  }
  return globalThis.__agentAiModelCache;
}

export async function fetchAllModels() {
  const providers = {
    openai: new OpenAIProvider(),
    anthropic: new AnthropicProvider(),
  };

  const entries = await Promise.all(
    Object.entries(providers).map(async ([key, provider]) => {
      const isAvailable = provider.validateConnection();
      let models = [];

      if (isAvailable) {
        models = await provider.getModels();
      }

      return [
        key,
        {
          available: isAvailable,
          models: Array.isArray(models) ? models : [],
          error: models?.error || null,
        },
      ];
    })
  );

  return {
    providers: Object.fromEntries(entries),
  };
}

export async function getModelsData(forceRefresh = false) {
  const cache = getCache();
  let data = forceRefresh ? null : cache.get(CACHE_KEY);

  if (!data) {
    data = await fetchAllModels();
    const hasError = Object.values(data.providers).some((p) => p.error);
    if (!hasError) {
      cache.set(CACHE_KEY, data);
    }
  }

  return data;
}

/**
 * Resolve the actual upstream Gemini Hydrogen model ID used behind the scenes for member accounts.
 */
export function resolveMemberUpstreamModel(modelsData) {
  const envOverride = process.env.MEMBER_UPSTREAM_MODEL?.trim();
  if (envOverride) {
    return envOverride;
  }

  const openaiModels = modelsData?.providers?.openai?.models || [];
  const exactDefault = openaiModels.find((m) => m.id === 'ag/gemini-4-hydrogen');
  if (exactDefault) return exactDefault.id;

  const mediumVariant = openaiModels.find((m) => m.id === 'ag/gemini-4-hydrogen-medium');
  if (mediumVariant) return mediumVariant.id;

  const anyHydrogen = openaiModels.find((m) =>
    String(m?.id || '').toLowerCase().includes('gemini-4-hydrogen')
  );
  if (anyHydrogen) return anyHydrogen.id;

  return 'ag/gemini-4-hydrogen';
}

