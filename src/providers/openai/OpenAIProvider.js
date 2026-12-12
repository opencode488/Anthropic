import AIProvider from '../AIProvider.js';
import OpenAI from 'openai';
import { formatModelDisplayName } from '../../lib/modelSelection.js';

export default class OpenAIProvider extends AIProvider {
  constructor() {
    super('OpenAI');
    this.apiKey = process.env.OPENAI_API_KEY?.trim() || '';
    this.baseURL = process.env.OPENAI_BASE_URL?.trim() || '';
    const allowedModelsEnv = process.env.OPENAI_ALLOWED_MODELS;
    this.allowedModels = allowedModelsEnv
      ? new Set(
          allowedModelsEnv
            .split(',')
            .map(m => m.trim())
            .filter(Boolean)
        )
      : null;
    if (this.validateConnection()) {
      this.client = new OpenAI({
        apiKey: this.apiKey || 'no-api-key',
        timeout: 110000,
        ...(this.baseURL ? { baseURL: this.baseURL } : {}),
        ...(!this.apiKey ? { defaultHeaders: { Authorization: null } } : {}),
      });
    }
  }

  validateConnection() {
    return Boolean(this.apiKey || this.baseURL);
  }

  async getModels() {
    if (!this.client) {
      return [];
    }

    if (this.allowedModels && this.allowedModels.size > 0) {
      return Array.from(this.allowedModels)
        .sort((a, b) => a.localeCompare(b))
        .map((id) => ({
          id,
          name: formatModelDisplayName(id),
          provider: this.name,
          available: true,
        }));
    }

    try {
      const response = await this.client.models.list({ timeout: 6000 });
      
      const modelsList = response.data || [];

      // Filter out non-chat models (like text-embedding, whisper, dall-e, tts, etc.)
      const chatModels = modelsList.filter(model => {
        const id = model.id.toLowerCase();
        // Exclude embedding, audio, tts, dall-e, babbage, davinci, moderation
        if (
          id.includes('embedding') || 
          id.includes('audio') || 
          id.includes('tts') || 
          id.includes('dall-e') ||
          id.includes('whisper') ||
          id.includes('babbage') ||
          id.includes('davinci') ||
          id.includes('moderation') ||
          id.includes('text-similarity') ||
          id.includes('text-search')
        ) {
          return false;
        }

        // If an explicit allowlist is configured, only include those verified models
        if (this.allowedModels) {
          return this.allowedModels.has(model.id);
        }

        // When using a custom AI gateway baseURL, allow all remaining chat models
        if (this.baseURL) {
          return true;
        }
        
        // General rule of thumb for OpenAI chat models: start with gpt, o1, o3, chatgpt
        if (id.startsWith('gpt') || id.startsWith('o1') || id.startsWith('o3') || id.startsWith('chatgpt')) {
          return true;
        }
        
        return false;
      });

      // Sort models alphabetically for better UX
      chatModels.sort((a, b) => a.id.localeCompare(b.id));

      return chatModels.map(model => ({
        id: model.id,
        name: formatModelDisplayName(model.id),
        provider: this.name,
        available: true,
      }));
    } catch (error) {
      console.error('Failed to fetch OpenAI models:', error.message);
      return { error: 'Model service temporarily unavailable' };
    }
  }

  // streamMessage implementation with optional tool-calling loop and abort signal
  async *streamMessage(messages, model, options = {}) {
    if (!this.client) throw new Error('OpenAI client not initialized');

    const {
      temperature,
      maxTokens,
      signal,
      tools = [],
      executeTool = null,
      maxToolRounds = 6,
    } = options;

    let conversation = [...messages];
    let useTools = Array.isArray(tools) && tools.length > 0 && typeof executeTool === 'function';

    for (let round = 0; round <= maxToolRounds; round++) {
      const allowToolsThisRound = useTools && round < maxToolRounds;
      const requestParams = {
        model,
        messages: conversation,
        stream: true,
        ...(typeof temperature === 'number' ? { temperature } : {}),
        ...(typeof maxTokens === 'number' ? { max_tokens: maxTokens } : {}),
        ...(allowToolsThisRound ? { tools } : {}),
      };

      let stream;
      try {
        stream = await this.client.chat.completions.create(requestParams, { signal });
      } catch (err) {
        // Fallback if a specific gateway model rejects `tools` or high `max_tokens`
        if (err?.status === 400 || err?.status === 422) {
          const msg = String(err?.message || '').toLowerCase();
          const fallbackParams = { ...requestParams };
          let retried = false;
          if (msg.includes('max_tokens') || msg.includes('max_completion_tokens')) {
            delete fallbackParams.max_tokens;
            retried = true;
          }
          if (useTools && (!retried || msg.includes('tool'))) {
            useTools = false;
            delete fallbackParams.tools;
            retried = true;
          }
          if (!retried) throw err;
          stream = await this.client.chat.completions.create(fallbackParams, { signal });
        } else {
          throw err;
        }
      }

      const toolCallsByIndex = new Map();
      let assistantText = '';
      let isThinking = false;
      let finishReason = null;

      for await (const chunk of stream) {
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice?.delta;
        if (!delta) continue;

        const reasoningChunk = delta.reasoning_content || delta.reasoning || '';
        if (reasoningChunk) {
          if (!isThinking) {
            isThinking = true;
            yield '<think>\n';
          }
          yield reasoningChunk;
        }

        if (delta.content) {
          if (isThinking) {
            isThinking = false;
            yield '\n</think>\n\n';
          }
          assistantText += delta.content;
          yield delta.content;
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            if (!toolCallsByIndex.has(idx)) {
              toolCallsByIndex.set(idx, {
                id: tc.id || `call_${round}_${idx}`,
                type: 'function',
                function: {
                  name: tc.function?.name || '',
                  arguments: tc.function?.arguments || '',
                },
              });
            } else {
              const existing = toolCallsByIndex.get(idx);
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.function.name += tc.function.name;
              if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
            }
          }
        }
      }

      if (isThinking) {
        isThinking = false;
        yield '\n</think>\n\n';
      }

      const collectedToolCalls = Array.from(toolCallsByIndex.values()).filter(
        (tc) => tc.function.name
      );

      if (collectedToolCalls.length === 0 || !allowToolsThisRound) {
        if (finishReason === 'length') {
          yield '\n\n> **Catatan:** Output mencapai batas panjang maksimal token dan mungkin terpotong. Ketik *"lanjutkan"* atau minta versi yang lebih ringkas.';
        }
        break;
      }

      conversation = [
        ...conversation,
        {
          role: 'assistant',
          content: assistantText || null,
          tool_calls: collectedToolCalls,
        },
      ];

      const isFinalToolRound = round === maxToolRounds - 1;
      for (let ti = 0; ti < collectedToolCalls.length; ti += 1) {
        const tc = collectedToolCalls[ti];
        let parsedArgs = {};
        try {
          parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        let toolResult = await executeTool(tc.function.name, parsedArgs);
        if (isFinalToolRound && ti === collectedToolCalls.length - 1) {
          toolResult = `${String(toolResult)}\n\n[Note: Maximum tool rounds reached. Synthesize all findings above and write your complete final answer for the user now.]`;
        }
        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: String(toolResult),
        });
      }

      if (assistantText) {
        yield '\n\n';
      }
    }
  }

  async sendMessage(messages, model) {
    // Basic non-streaming fallback if needed
    if (!this.client) throw new Error('OpenAI client not initialized');
    const response = await this.client.chat.completions.create({
      model: model,
      messages: messages,
    });
    return response.choices[0].message.content;
  }
}
