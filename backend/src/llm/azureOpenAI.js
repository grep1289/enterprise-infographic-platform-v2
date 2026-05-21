// backend/src/llm/azureOpenAI.js
import axios from 'axios';

/**
 * Generate infographic AST using Azure OpenAI.
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @returns {Promise<string>}
 */
export async function generateWithAzureOpenAI(systemPrompt, userPrompt) {
  const key = process.env.AZURE_OPENAI_API_KEY;
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT ?? 'gpt-4o';

  if (!key) throw new Error('AZURE_OPENAI_API_KEY is not set');
  if (!endpoint) throw new Error('AZURE_OPENAI_ENDPOINT is not set');

  const url = `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=2024-02-01`;

  const response = await axios.post(
    url,
    {
      temperature: 0,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    },
    {
      headers: {
        'api-key': key,
        'content-type': 'application/json'
      }
    }
  );

  return response.data.choices[0].message.content;
}
