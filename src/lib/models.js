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

