// backend/src/llm/ollama.js
import axios from 'axios';

/**
 * Generate infographic AST using a local Ollama model.
 * Ollama doesn't have a separate system field in /api/generate,
 * so we prepend the system prompt as a SYSTEM block in the prompt.
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @returns {Promise<string>}
 */
export async function generateWithOllama(systemPrompt, userPrompt) {
  const baseUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL ?? 'llama3.1';

  const response = await axios.post(
    `${baseUrl}/api/generate`,
    {
      model,
      stream: false,
      options: { temperature: 0 },
      prompt: `SYSTEM:\n${systemPrompt}\n\nUSER:\n${userPrompt}`
    }
  );

  return response.data.response;
}
