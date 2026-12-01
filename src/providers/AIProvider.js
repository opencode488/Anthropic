export default class AIProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * Fetch available models from the provider.
   * @returns {Promise<Array>} Array of model objects { id, name, ...metadata }
   */
  async getModels() {
    throw new Error(`getModels() must be implemented by ${this.name} provider`);
  }

  async sendMessage(messages, model) {
    throw new Error(`sendMessage() must be implemented by ${this.name} provider`);
  }

  async streamMessage(messages, model) {
    throw new Error(`streamMessage() must be implemented by ${this.name} provider`);
  }

  /**
   * Validate if the API key is present and connection can be established.
   * @returns {boolean}
   */
  validateConnection() {
    throw new Error(`validateConnection() must be implemented by ${this.name} provider`);
  }
}
