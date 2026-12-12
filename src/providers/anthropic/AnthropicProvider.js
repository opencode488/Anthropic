import AIProvider from '../AIProvider.js';
import Anthropic from '@anthropic-ai/sdk';

export default class AnthropicProvider extends AIProvider {
  constructor() {
    super('Anthropic');
    this.apiKey = process.env.ANTHROPIC_API_KEY;
    if (this.validateConnection()) {
      this.client = new Anthropic({ apiKey: this.apiKey });
    }
  }

  validateConnection() {
    return !!this.apiKey;
  }

  async getModels() {
    if (!this.client) {
      return [];
    }

    try {
      // Fetch models using Anthropic API v1/models endpoint
      // Ensure the SDK supports this, otherwise fallback to fetch
      let models = [];
      
      if (typeof this.client.models?.list === 'function') {
        const response = await this.client.models.list();
        models = response.data || [];
      } else {
        // Fallback using direct fetch if sdk doesn't support models.list() yet
        const response = await fetch('https://api.anthropic.com/v1/models', {
          headers: {
            'x-api-key': this.apiKey,
            'anthropic-version': '2023-06-01'
          }
        });
        
        if (response.ok) {
          const data = await response.json();
          models = data.data || [];
        } else {
          console.error('Anthropic API returned status:', response.status);
        }
      }

      // Filter out non-claude models if any exist, or just format
      return models.map(model => ({
        id: model.id,
        name: model.display_name || model.id,
        provider: this.name,
        available: true,
      }));
    } catch (error) {
      console.error('Failed to fetch Anthropic models:', error.message);
      return { error: 'Anthropic API Error: ' + (error?.error?.message || error.message || 'Invalid API Key') };
    }
  }

  async *streamMessage(messages, model, options = {}) {
    if (!this.client) throw new Error('Anthropic client not initialized');

    const { temperature, maxTokens, signal } = options;
    
    let system = undefined;
    const filteredMessages = messages
      .filter(m => {
        if (m.role === 'system') {
          system = typeof m.content === 'string' ? m.content : system;
          return false;
        }
        return true;
      })
      .map(m => {
        if (!Array.isArray(m.content)) {
          return m;
        }
        const converted = m.content.map(part => {
          if (part.type === 'image_url' && part.image_url?.url?.startsWith('data:')) {
            const match = part.image_url.url.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              return {
                type: 'image',
                source: { type: 'base64', media_type: match[1], data: match[2] },
              };
            }
          }
          if (part.type === 'file' && part.file?.file_data?.startsWith('data:')) {
            const match = part.file.file_data.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              return {
                type: 'document',
                source: { type: 'base64', media_type: match[1], data: match[2] },
              };
            }
          }
          return part;
        });
        return { ...m, content: converted };
      });

    const stream = await this.client.messages.create(
      {
        model: model,
        max_tokens: typeof maxTokens === 'number' ? maxTokens : 8192,
        ...(typeof temperature === 'number' ? { temperature } : {}),
        system: system,
        messages: filteredMessages,
        stream: true,
      },
      { signal }
    );

    let hitTokenLimit = false;
    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        yield chunk.delta.text;
      }
      if (chunk.type === 'message_delta' && chunk.delta?.stop_reason === 'max_tokens') {
        hitTokenLimit = true;
      }
    }

    if (hitTokenLimit) {
      yield '\n\n> **Catatan:** Output mencapai batas panjang maksimal token dan mungkin terpotong. Ketik *"lanjutkan"* atau minta versi yang lebih ringkas.';
    }
  }
}
