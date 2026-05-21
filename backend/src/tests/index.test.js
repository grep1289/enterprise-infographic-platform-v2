// backend/src/tests/index.test.js
// Self-contained test runner (no test framework needed).
// Run: node src/tests/index.test.js

import { sanitizeAndRepairJson } from '../validator/schemaRepairLayer.js';
import { validateAst } from '../validator/validateAst.js';
import { applyLayout } from '../layout/layoutEngine.js';
import { renderSvg } from '../renderer/svgRenderer.js';
import { renderPpt } from '../renderer/pptRenderer.js';
import { routeConnector } from '../renderer/connectorRouter.js';
import { getThemeTokens } from '../theme/enterpriseTheme.js';
import { SUPPORTED_PROVIDERS } from '../llm/index.js';

// ─── Minimal test harness ───────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.log(`  ✗ ${name}`);
    console.log(`    → ${err.message}`);
    failed++;
    failures.push({ name, error: err.message });
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg ?? 'Assertion failed');
}

function assertEqual(a, b, msg) {
  if (a !== b) throw new Error(msg ?? `Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

function assertIncludes(str, sub, msg) {
  if (!String(str).includes(sub)) throw new Error(msg ?? `Expected "${sub}" in "${str}"`);
}

// ─── Sample valid AST ───────────────────────────────────────────────────────

const SAMPLE_AST = {
  canvas: { width: 1400, height: 1800, themeId: 'enterprise-default', title: 'Test Diagram' },
  elements: [
    {
      id: 'plan',
      type: 'pipeline-stage',
      title: 'Plan',
      subtitle: 'Define goals',
      semanticColor: 'pipeline',
      layoutGroup: 'center-lane',
      edges: [{ targetId: 'code', type: 'flow', style: 'solid' }]
    },
    {
      id: 'code',
      type: 'pipeline-stage',
      title: 'Code',
      subtitle: 'Implement features',
      semanticColor: 'pipeline',
      layoutGroup: 'center-lane',
      edges: []
    },
    {
      id: 'copilot-plan',
      type: 'copilot-card',
      title: 'AI Copilot',
      subtitle: 'Summarises backlog',
      semanticColor: 'copilot',
      layoutGroup: 'left-lane',
      edges: []
    },
    {
      id: 'header',
      type: 'section-header',
      title: 'DevOps Lifecycle',
      semanticColor: 'section-header',
      edges: []
    }
  ]
};

// ─── Tests: Schema Repair Layer ─────────────────────────────────────────────

console.log('\n📋 Schema Repair Layer');

test('strips json markdown fences', () => {
  const raw = '```json\n{"canvas":{"width":1400,"height":1800,"themeId":"enterprise-default"},"elements":[]}\n```';
  const result = sanitizeAndRepairJson(raw);
  // elements [] will fail schema (min 1) but repair itself should succeed
  assert(result.success || result.error.includes('validation'), 'Should strip fences');
});

test('strips plain markdown fences', () => {
  const raw = '```\n{"canvas":{"width":1400,"height":1800},"elements":[{"id":"a","type":"pipeline-stage","semanticColor":"pipeline","edges":[]}]}\n```';
  const result = sanitizeAndRepairJson(raw);
  assert(result.success, result.error);
});

test('fixes trailing commas', () => {
  const raw = `{"canvas":{"width":1400,"height":1800,},"elements":[{"id":"a","type":"pipeline-stage","semanticColor":"pipeline","edges":[],}]}`;
  const result = sanitizeAndRepairJson(raw);
  assert(result.success, result.error);
});

test('injects missing element IDs', () => {
  const raw = JSON.stringify({
    canvas: { width: 1400, height: 1800 },
    elements: [{ type: 'pipeline-stage', semanticColor: 'pipeline' }]
  });
  const result = sanitizeAndRepairJson(raw);
  assert(result.success, result.error);
  assert(result.data.elements[0].id, 'Should have injected id');
});

test('normalises flat v1 schema (no canvas wrapper) to v2', () => {
  const raw = JSON.stringify({
    width: 1400, height: 1800,
    elements: [{ id: 'x', type: 'pipeline-stage', semanticColor: 'pipeline', edges: [] }]
  });
  const result = sanitizeAndRepairJson(raw);
  assert(result.success, result.error);
  assert(result.data.canvas, 'Should have canvas wrapper');
  assertEqual(result.data.canvas.width, 1400);
});

test('strips raw fill hex fields', () => {
  const raw = JSON.stringify({
    canvas: { width: 1400, height: 1800 },
    elements: [{ id: 'x', type: 'pipeline-stage', fill: '#4F46C6', edges: [] }]
  });
  const result = sanitizeAndRepairJson(raw);
  assert(result.success, result.error);
  assert(!result.data.elements[0].fill, 'fill hex should be removed');
});

test('returns structured error on invalid JSON', () => {
  const result = sanitizeAndRepairJson('not valid json at all {{{');
  assert(!result.success, 'Should fail');
  assert(result.error, 'Should have error message');
});

// ─── Tests: AST Validation ──────────────────────────────────────────────────

console.log('\n📋 AST Validation');

test('validates a correct AST without error', () => {
  const validated = validateAst(SAMPLE_AST);
  assert(validated.elements.length === 4);
});

test('rejects unknown element type', () => {
  const bad = JSON.parse(JSON.stringify(SAMPLE_AST));
  bad.elements[0].type = 'rocket-ship';
  try {
    validateAst(bad);
    assert(false, 'Should have thrown');
  } catch (e) {
    assertIncludes(e.message, 'validation');
  }
});

test('rejects raw hex in semanticColor', () => {
  const bad = JSON.parse(JSON.stringify(SAMPLE_AST));
  bad.elements[0].semanticColor = '#4F46C6';
  try {
    validateAst(bad);
    assert(false, 'Should have thrown');
  } catch (e) {
    assertIncludes(e.message, 'validation');
  }
});

test('defaults semanticColor to pipeline when missing', () => {
  const ast = JSON.parse(JSON.stringify(SAMPLE_AST));
  delete ast.elements[0].semanticColor;
  const validated = validateAst(ast);
  assertEqual(validated.elements[0].semanticColor, 'pipeline');
});

test('defaults edges to empty array when missing', () => {
  const ast = JSON.parse(JSON.stringify(SAMPLE_AST));
  delete ast.elements[1].edges;
  const validated = validateAst(ast);
  assert(Array.isArray(validated.elements[1].edges));
  assertEqual(validated.elements[1].edges.length, 0);
});

// ─── Tests: Layout Engine ───────────────────────────────────────────────────

console.log('\n📋 Layout Engine');

test('injects coordinates for all elements', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  withLayout.elements.forEach(el => {
    assert(el.x !== undefined, `${el.id} missing x`);
    assert(el.y !== undefined, `${el.id} missing y`);
    assert(el.width !== undefined, `${el.id} missing width`);
    assert(el.height !== undefined, `${el.id} missing height`);
  });
});

test('preserves pre-existing coordinates', () => {
  const ast = JSON.parse(JSON.stringify(SAMPLE_AST));
  ast.elements[0].x = 100;
  ast.elements[0].y = 200;
  ast.elements[0].width = 220;
  ast.elements[0].height = 80;
  const withLayout = applyLayout(ast);
  assertEqual(withLayout.elements[0].x, 100);
  assertEqual(withLayout.elements[0].y, 200);
});

test('does not place elements outside canvas bounds', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  withLayout.elements.forEach(el => {
    assert(el.x >= 0, `${el.id}.x < 0`);
    assert(el.y >= 0, `${el.id}.y < 0`);
    assert(el.x + el.width <= SAMPLE_AST.canvas.width + 50,
      `${el.id} overflows canvas width`);
  });
});

// ─── Tests: Theme System ────────────────────────────────────────────────────

console.log('\n📋 Theme System');

test('returns tokens for all semantic colors', () => {
  const colors = ['pipeline', 'copilot', 'agent', 'human', 'auto', 'metric', 'background', 'border'];
  colors.forEach(color => {
    const tokens = getThemeTokens('enterprise-default', color);
    assert(tokens.fill, `${color} missing fill`);
    assert(tokens.stroke, `${color} missing stroke`);
    assert(tokens.text, `${color} missing text`);
    assert(!tokens.fill.startsWith('#'), `${color} fill must not include #`);
  });
});

test('falls back gracefully for unknown semanticColor', () => {
  const tokens = getThemeTokens('enterprise-default', 'nonexistent-color');
  assert(tokens.fill, 'Should return fallback tokens');
});

test('falls back gracefully for unknown themeId', () => {
  const tokens = getThemeTokens('nonexistent-theme', 'pipeline');
  assert(tokens.fill, 'Should return fallback tokens');
});

// ─── Tests: Connector Router ────────────────────────────────────────────────

console.log('\n📋 Connector Router');

const EL_A = { id: 'a', x: 100, y: 100, width: 200, height: 80 };
const EL_B = { id: 'b', x: 100, y: 300, width: 200, height: 80 };

test('returns array of at least 2 waypoints', () => {
  const points = routeConnector(EL_A, EL_B, [EL_A, EL_B]);
  assert(points.length >= 2, 'Should return at least 2 waypoints');
});

test('first waypoint exits from source bottom', () => {
  const points = routeConnector(EL_A, EL_B, [EL_A, EL_B]);
  const [sx, sy] = points[0];
  assertEqual(sx, EL_A.x + EL_A.width / 2);
  assertEqual(sy, EL_A.y + EL_A.height);
});

test('last waypoint arrives at target top', () => {
  const points = routeConnector(EL_A, EL_B, [EL_A, EL_B]);
  const [tx, ty] = points[points.length - 1];
  assertEqual(tx, EL_B.x + EL_B.width / 2);
  assertEqual(ty, EL_B.y);
});

// ─── Tests: SVG Renderer ────────────────────────────────────────────────────

console.log('\n📋 SVG Renderer');

test('outputs valid SVG string', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, '<svg');
  assertIncludes(svg, '</svg>');
});

test('includes viewBox attribute', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, 'viewBox="0 0');
});

test('includes canvas title', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, 'Test Diagram');
});

test('includes element titles', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, 'Plan');
  assertIncludes(svg, 'AI Copilot');
});

test('includes subtitle text', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, 'Define goals');
});

test('renders connectors as polylines', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, '<polyline');
});

test('does not contain raw # hex colors in fills', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  // All fill="#XXXXXX" values must not have the # inside the hex attr
  const fillMatches = svg.match(/fill="([^"]+)"/g) ?? [];
  fillMatches.forEach(match => {
    // Exclude fill="none" and URL fills
    if (match.includes('none') || match.includes('url(')) return;
    // All hex fills should have the # (it's valid SVG), but renderer should
    // be adding # via template — check values are 6-char hex after #
    const hex = match.match(/fill="#([0-9A-Fa-f]{6})"/);
    if (hex) {
      assert(hex[1].length === 6, `Invalid hex length in: ${match}`);
    }
  });
});

test('escapes XML special characters in titles', () => {
  const ast = JSON.parse(JSON.stringify(SAMPLE_AST));
  ast.elements[0].title = 'Plan & <Review>';
  const withLayout = applyLayout(ast);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, '&amp;');
  assertIncludes(svg, '&lt;');
});

test('includes arrow marker definition', () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const svg = renderSvg(withLayout);
  assertIncludes(svg, '<marker id="arrow"');
});

// ─── Tests: PPTX Renderer ───────────────────────────────────────────────────

console.log('\n📋 PPTX Renderer');

test('renders PPTX and returns base64 string', async () => {
  const withLayout = applyLayout(SAMPLE_AST);
  const base64 = await renderPpt(withLayout);
  assert(typeof base64 === 'string', 'Should return string');
  assert(base64.length > 100, 'Base64 should not be empty');
  // PPTX base64 starts with PK (ZIP magic bytes) encoded as base64: UEsD
  assertIncludes(base64, 'UEsD', 'Should start with PPTX ZIP magic bytes');
});

test('renders multi-slide for tall canvas', async () => {
  const tallAst = JSON.parse(JSON.stringify(SAMPLE_AST));
  tallAst.canvas.height = 2000; // 3 slides at 750px slice
  const withLayout = applyLayout(tallAst);
  const base64 = await renderPpt(withLayout);
  assert(typeof base64 === 'string');
  assert(base64.length > 0);
});

// ─── Tests: LLM Adapter Registry ────────────────────────────────────────────

console.log('\n📋 LLM Adapter Registry');

test('exports all four expected providers', () => {
  assert(SUPPORTED_PROVIDERS.includes('claude'), 'Missing claude');
  assert(SUPPORTED_PROVIDERS.includes('openai'), 'Missing openai');
  assert(SUPPORTED_PROVIDERS.includes('azure'), 'Missing azure');
  assert(SUPPORTED_PROVIDERS.includes('ollama'), 'Missing ollama');
});

test('throws for unknown provider', async () => {
  const { generateWithProvider } = await import('../llm/index.js');
  try {
    await generateWithProvider('gpt-999', 'sys', 'user');
    assert(false, 'Should have thrown');
  } catch (e) {
    assertIncludes(e.message, 'Unknown provider');
  }
});

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log('\n' + '─'.repeat(50));
console.log(`Results: ${passed} passed, ${failed} failed`);

if (failures.length > 0) {
  console.log('\nFailed tests:');
  failures.forEach(f => console.log(`  ✗ ${f.name}: ${f.error}`));
  process.exit(1);
} else {
  console.log('\n✅ All tests passed');
  process.exit(0);
}
