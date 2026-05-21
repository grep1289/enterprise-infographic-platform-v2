// backend/src/routes/export.js
import express from 'express';
import { sanitizeAndRepairJson } from '../validator/schemaRepairLayer.js';
import { validateAst } from '../validator/validateAst.js';
import { applyLayout } from '../layout/layoutEngine.js';
import { renderPpt } from '../renderer/pptRenderer.js';

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const { ast } = req.body;
    if (!ast) {
      return res.status(400).json({ error: 'ast is required in request body' });
    }

    // Re-validate (don't trust client-sent AST blindly)
    let validated;
    try {
      validated = validateAst(ast);
    } catch (valErr) {
      // Try repair first (ast may have been modified client-side)
      const repaired = sanitizeAndRepairJson(JSON.stringify(ast));
      if (!repaired.success) {
        return res.status(422).json({ error: `Invalid AST: ${valErr.message}` });
      }
      validated = validateAst(repaired.data);
    }

    // Apply layout (idempotent — already-positioned elements unchanged)
    const withLayout = applyLayout(validated);

    // Render PPTX → base64
    const base64 = await renderPpt(withLayout);

    res.json({ pptx: base64 });
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
