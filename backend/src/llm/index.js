// backend/src/llm/index.js
// Single entry point for all LLM providers.
// Add new providers here without touching routes or business logic.

import { generateWithClaude } from './claude.js';
import { generateWithOpenAI } from './openai.js';
import { generateWithAzureOpenAI } from './azureOpenAI.js';
import { generateWithOllama } from './ollama.js';

const ADAPTERS = {
  claude:  generateWithClaude,
  openai:  generateWithOpenAI,
  azure:   generateWithAzureOpenAI,
  ollama:  generateWithOllama
};

export const SUPPORTED_PROVIDERS = Object.keys(ADAPTERS);

/**
 * Route to the correct LLM adapter based on provider name.
 * @param {string} provider   - 'claude' | 'openai' | 'azure' | 'ollama'
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @returns {Promise<string>} raw LLM output
 */
export async function generateWithProvider(provider, systemPrompt, userPrompt) {
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    throw new Error(
      `Unknown provider "${provider}". Supported: ${SUPPORTED_PROVIDERS.join(', ')}`
    );
  }
  return adapter(systemPrompt, userPrompt);
}
