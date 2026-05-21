// backend/src/validator/schemaRepairLayer.js

/**
 * Sanitise and repair raw LLM JSON output before schema validation.
 * Handles: markdown fences, preamble text, trailing commas, missing IDs, raw hex colors.
 *
 * @param {string} rawLlmString
 * @returns {{ success: boolean, data?: object, error?: string }}
 */
export function sanitizeAndRepairJson(rawLlmString) {
  try {
    let clean = rawLlmString.trim();

    // 1. If fenced code block present, extract content inside it
    //    Handles preamble: "Here is the diagram:\n```json\n{...}\n```"
    const fenceMatch = clean.match(/```(?:json)?\s*([\s\S]+?)```/i);
    if (fenceMatch) {
      clean = fenceMatch[1].trim();
    } else {
      // No fences — strip any leading prose by finding the first { character
      const jsonStart = clean.indexOf('{');
      if (jsonStart > 0) clean = clean.slice(jsonStart);
    }

    // 2. Remove trailing commas before ] or } (common LLM mistake)
    clean = clean.replace(/,(\s*[\]}])/g, '$1');

    // 3. Parse
    const parsed = JSON.parse(clean);

    // 4. Normalise top-level: support both flat {width,height,elements} and {canvas,elements}
    let normalised = parsed;
    if (parsed.elements && !parsed.canvas) {
      normalised = {
        canvas: {
          width: parsed.width ?? 1400,
          height: parsed.height ?? 1800,
          themeId: parsed.themeId ?? 'enterprise-default',
          title: parsed.title
        },
        elements: parsed.elements
      };
    }

    // 5. Ensure canvas defaults
    normalised.canvas = {
      width: 1400,
      height: 1800,
      themeId: 'enterprise-default',
      ...normalised.canvas
    };

    // 6. Inject missing element IDs
    if (Array.isArray(normalised.elements)) {
      normalised.elements = normalised.elements.map((el, i) => ({
        ...el,
        id: el.id || `${el.type ?? 'element'}-${i}`,
        edges: Array.isArray(el.edges) ? el.edges : []
      }));
    }

    // 7. Strip raw hex fill fields (v1 schema compat) — map to semanticColor if possible
    if (Array.isArray(normalised.elements)) {
      normalised.elements = normalised.elements.map(el => {
        const out = { ...el };
        if (out.fill && !out.semanticColor) {
          out.semanticColor = 'pipeline'; // fallback
        }
        delete out.fill; // always remove raw hex
        return out;
      });
    }

    return { success: true, data: normalised };
  } catch (err) {
    return { success: false, error: `JSON parse/repair failed: ${err.message}` };
  }
}
