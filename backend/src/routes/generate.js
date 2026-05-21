// backend/src/routes/generate.js
import express from 'express';
import { buildContentPrompt } from '../prompts/contentPrompt.js';
import { renderingContract } from '../prompts/renderingContract.js';
import { generateWithProvider, SUPPORTED_PROVIDERS } from '../llm/index.js';
import { sanitizeAndRepairJson } from '../validator/schemaRepairLayer.js';
import { validateAst } from '../validator/validateAst.js';
import { applyLayout } from '../layout/layoutEngine.js';
import { renderSvg } from '../renderer/svgRenderer.js';

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const { prompt, provider = 'claude' } = req.body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'prompt is required and must be a non-empty string' });
    }

    if (!SUPPORTED_PROVIDERS.includes(provider)) {
      return res.status(400).json({
        error: `Invalid provider "${provider}". Supported: ${SUPPORTED_PROVIDERS.join(', ')}`
      });
    }

    // 1. Build prompts
    const userPrompt = buildContentPrompt(prompt.trim());

    // 2. Call LLM
    let rawOutput;
    try {
      rawOutput = await generateWithProvider(provider, renderingContract, userPrompt);
    } catch (llmErr) {
      return res.status(502).json({ error: `LLM error (${provider}): ${llmErr.message}` });
    }

    // 3. Repair JSON
    const repaired = sanitizeAndRepairJson(rawOutput);
    if (!repaired.success) {
      return res.status(422).json({ error: repaired.error, raw: rawOutput.slice(0, 500) });
    }

    // 4. Validate schema
    let validated;
    try {
      validated = validateAst(repaired.data);
    } catch (valErr) {
      return res.status(422).json({ error: valErr.message });
    }

    // 5. Apply layout
    const withLayout = applyLayout(validated);

    // 6. Render SVG preview
    const svg = renderSvg(withLayout);

    res.json({ ast: withLayout, svg, provider });
  } catch (err) {
    console.error('Generate error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
