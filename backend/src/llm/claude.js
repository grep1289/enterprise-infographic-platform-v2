// backend/src/llm/claude.js
import axios from 'axios';

/**
 * Generate infographic AST using Anthropic Claude.
 * @param {string} systemPrompt  - rendering contract
 * @param {string} userPrompt    - content prompt
 * @returns {Promise<string>}    - raw LLM output (JSON string)
 */
export async function generateWithClaude(systemPrompt, userPrompt) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set in environment');
  }

  const response = await axios.post(
    'https://api.anthropic.com/v1/messages',
    {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4000,
      temperature: 0,          // deterministic output
      system: systemPrompt,    // rendering contract as system prompt
      messages: [
        { role: 'user', content: userPrompt }
      ]
    },
    {
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      }
    }
  );

  return response.data.content[0].text;
}
