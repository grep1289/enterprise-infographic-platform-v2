// backend/src/prompts/contentPrompt.js

/**
 * Build the user-facing content prompt from raw business intent.
 * @param {string} userPrompt
 * @returns {string}
 */
export function buildContentPrompt(userPrompt) {
  return `Create an enterprise infographic diagram for the following business intent:

${userPrompt}

The diagram should be:
- Executive-friendly and suitable for CIO / board presentations
- Enterprise architecture style with clear structure
- Optimised for PowerPoint export as fully editable native shapes
- Clean, structured, and free of decorative elements

Include a logical flow of elements with edges connecting them.
Use appropriate semantic colors for each element type.
Group related elements using layoutGroup hints.`;
}
