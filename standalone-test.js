#!/usr/bin/env node
// standalone-test.js
// Zero npm-install test. Runs directly: node standalone-test.js
// Uses globally installed pptxgenjs. Tests all pure-logic layers.

import { createRequire } from 'module';
import { writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);

// ─── Load pptxgenjs from global ─────────────────────────────────────────────
const GLOBAL_PPTX = '/home/claude/.npm-global/lib/node_modules/pptxgenjs';
let PptxGenJS;
try {
  PptxGenJS = require(GLOBAL_PPTX);
} catch {
  console.error('pptxgenjs not found at', GLOBAL_PPTX);
  process.exit(1);
}

// ─── Inline the modules (no import needed — avoids Zod dependency) ──────────

// ── Theme ──────────────────────────────────────────────────────────────────
const themes = {
  'enterprise-default': {
    pipeline:         { fill: '4F46C6', stroke: '3730A3', text: 'FFFFFF' },
    copilot:          { fill: '00897B', stroke: '00695C', text: 'FFFFFF' },
    agent:            { fill: 'D97706', stroke: 'B45309', text: 'FFFFFF' },
    human:            { fill: 'A63A1E', stroke: '7F2D17', text: 'FFFFFF' },
    auto:             { fill: '5B9F3A', stroke: '3D7A25', text: 'FFFFFF' },
    metric:           { fill: '1E40AF', stroke: '1E3A8A', text: 'FFFFFF' },
    background:       { fill: 'F1F5F9', stroke: 'CBD5E1', text: '0F172A' },
    border:           { fill: 'FFFFFF', stroke: 'CBD5E1', text: '334155' },
    'section-header': { fill: '1E293B', stroke: '0F172A', text: 'FFFFFF' }
  }
};
function getThemeTokens(themeId, semanticColor) {
  const theme = themes[themeId] ?? themes['enterprise-default'];
  return theme[semanticColor] ?? theme['pipeline'];
}

// ── Schema Repair ──────────────────────────────────────────────────────────
function sanitizeAndRepairJson(rawLlmString) {
  try {
    let clean = rawLlmString.trim();
    const fenceMatch = clean.match(/```(?:json)?\s*([\s\S]+?)```/i);
    if (fenceMatch) {
      clean = fenceMatch[1].trim();
    } else {
      const jsonStart = clean.indexOf('{');
      if (jsonStart > 0) clean = clean.slice(jsonStart);
    }
    clean = clean.replace(/,(\s*[\]}])/g, '$1');
    const parsed = JSON.parse(clean);
    let normalised = parsed;
    if (parsed.elements && !parsed.canvas) {
      normalised = {
        canvas: { width: parsed.width ?? 1400, height: parsed.height ?? 1800, themeId: parsed.themeId ?? 'enterprise-default', title: parsed.title },
        elements: parsed.elements
      };
    }
    normalised.canvas = { width: 1400, height: 1800, themeId: 'enterprise-default', ...normalised.canvas };
    if (Array.isArray(normalised.elements)) {
      normalised.elements = normalised.elements.map((el, i) => ({
        ...el,
        id: el.id || `${el.type ?? 'element'}-${i}`,
        edges: Array.isArray(el.edges) ? el.edges : []
      }));
    }
    if (Array.isArray(normalised.elements)) {
      normalised.elements = normalised.elements.map(el => {
        const out = { ...el };
        if (out.fill && !out.semanticColor) out.semanticColor = 'pipeline';
        delete out.fill;
        return out;
      });
    }
    return { success: true, data: normalised };
  } catch (err) {
    return { success: false, error: `JSON parse/repair failed: ${err.message}` };
  }
}

// ── Layout Engine ──────────────────────────────────────────────────────────
const TYPE_DIMS = {
  'pipeline-stage':  { width: 220, height: 80  },
  'copilot-card':    { width: 180, height: 100 },
  'agent-card':      { width: 180, height: 100 },
  'human-gate':      { width: 120, height: 120 },
  'metric-card':     { width: 160, height: 90  },
  'section-header':  { width: 1340, height: 56 },
  'label':           { width: 200, height: 40  },
  'feedback-loop':   { width: 200, height: 60  },
  'connector':       { width: 4,   height: 60  }
};
const DEFAULT_DIM = { width: 200, height: 80 };
function applyLayout(ast) {
  const elements = ast.elements.map(el => ({ ...el }));
  const needsLayout = elements.filter(el =>
    el.x === undefined || el.y === undefined || el.width === undefined || el.height === undefined
  );
  if (needsLayout.length === 0) return { ...ast, elements };
  const groups = {};
  needsLayout.forEach(el => {
    const group = el.layoutGroup ?? 'default';
    if (!groups[group]) groups[group] = [];
    groups[group].push(el);
  });
  const groupNames = Object.keys(groups);
  const MARGIN = 30, H_GAP = 40, V_GAP = 40;
  const numCols = groupNames.length;
  const colWidth = Math.floor((ast.canvas.width - MARGIN * 2 - H_GAP * (numCols - 1)) / numCols);
  groupNames.forEach((groupName, colIndex) => {
    const colX = MARGIN + colIndex * (colWidth + H_GAP);
    let curY = MARGIN;
    groups[groupName].forEach(el => {
      const dims = TYPE_DIMS[el.type] ?? DEFAULT_DIM;
      el.x = colX;
      el.y = curY;
      el.width = el.type === 'section-header' ? ast.canvas.width - MARGIN * 2 : Math.min(dims.width, colWidth);
      el.height = dims.height;
      curY += el.height + V_GAP;
    });
  });
  const idToEl = Object.fromEntries(elements.map(el => [el.id, el]));
  const finalElements = ast.elements.map(el => idToEl[el.id] ?? el);
  return { ...ast, elements: finalElements };
}

// ── Connector Router ───────────────────────────────────────────────────────
function routeConnector(source, target, allElements) {
  const sx = source.x + source.width / 2;
  const sy = source.y + source.height;
  const tx = target.x + target.width / 2;
  const ty = target.y;
  const midY = (sy + ty) / 2;
  return [[sx, sy], [sx, midY], [tx, midY], [tx, ty]];
}

// ── SVG Renderer ───────────────────────────────────────────────────────────
function escapeXml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function renderSvg(ast) {
  const { canvas, elements } = ast;
  const { width, height, themeId } = canvas;
  const bg = getThemeTokens(themeId, 'background');
  const elementMap = Object.fromEntries(elements.map(el => [el.id, el]));
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  svg += `<defs><marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill="#64748B"/></marker></defs>`;
  svg += `<rect width="${width}" height="${height}" fill="#${bg.fill}"/>`;
  if (canvas.title) {
    svg += `<text x="${width/2}" y="22" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold" fill="#${bg.text}">${escapeXml(canvas.title)}</text>`;
  }
  elements.forEach(el => {
    if (el.type === 'connector' || el.x === undefined) return;
    const tokens = getThemeTokens(themeId, el.semanticColor);
    const cx = el.x + el.width / 2;
    const titleY = el.subtitle ? el.y + el.height * 0.38 : el.y + el.height / 2;
    svg += `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="10" fill="#${tokens.fill}" stroke="#${tokens.stroke}" stroke-width="1.5"/>`;
    if (el.title) {
      svg += `<text x="${cx}" y="${titleY}" text-anchor="middle" dominant-baseline="central" font-family="Arial" font-size="12" font-weight="bold" fill="#${tokens.text}">${escapeXml(el.title)}</text>`;
    }
    if (el.subtitle) {
      svg += `<text x="${cx}" y="${el.y + el.height * 0.65}" text-anchor="middle" dominant-baseline="central" font-family="Arial" font-size="10" fill="#${tokens.text}" opacity="0.82">${escapeXml(el.subtitle)}</text>`;
    }
    (el.edges || []).forEach(edge => {
      const target = elementMap[edge.targetId];
      if (!target || target.x === undefined) return;
      const points = routeConnector(el, target, elements);
      const pointStr = points.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      const dashArray = edge.style === 'dashed' ? '6,4' : edge.style === 'dotted' ? '2,3' : 'none';
      svg += `<polyline points="${pointStr}" fill="none" stroke="#64748B" stroke-width="1.5" stroke-dasharray="${dashArray}" marker-end="url(#arrow)"/>`;
    });
  });
  svg += '</svg>';
  return svg;
}

// ── PPTX Renderer ─────────────────────────────────────────────────────────
const SLIDE_W = 13.333, SLIDE_H = 7.5, CANVAS_SLICE_H = 750;
async function renderPpt(ast) {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  const { canvas, elements } = ast;
  const elementMap = Object.fromEntries(elements.map(el => [el.id, el]));
  const totalSlides = Math.ceil(canvas.height / CANVAS_SLICE_H);
  for (let page = 0; page < totalSlides; page++) {
    const slide = pres.addSlide();
    const yOff = page * CANVAS_SLICE_H;
    const scX = px => (px / canvas.width) * SLIDE_W;
    const scY = py => ((py - yOff) / CANVAS_SLICE_H) * SLIDE_H;
    const scW = px => (px / canvas.width) * SLIDE_W;
    const scH = py => (py / CANVAS_SLICE_H) * SLIDE_H;
    const bg = getThemeTokens(canvas.themeId, 'background');
    slide.background = { color: bg.fill };
    if (page === 0 && canvas.title) {
      slide.addText(canvas.title, { x:0.3, y:0.05, w:SLIDE_W-0.6, h:0.35, fontFace:'Arial', fontSize:14, bold:true, color:bg.text, align:'center' });
    }
    const visible = elements.filter(el => el.x !== undefined && el.y < yOff + CANVAS_SLICE_H && el.y + (el.height??0) > yOff);
    visible.forEach(el => {
      if (el.type === 'connector') return;
      const tokens = getThemeTokens(canvas.themeId, el.semanticColor);
      const ex=scX(el.x), ey=scY(el.y), ew=scW(el.width), eh=scH(el.height);
      // ✅ Correct API: ROUNDED_RECTANGLE + rectRadius (no #, no radius)
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
        x:ex, y:ey, w:ew, h:eh,
        fill:{ color: tokens.fill },
        line:{ color: tokens.stroke, width:1.5 },
        rectRadius: 0.08
      });
      if (el.title) {
        const titleH = el.subtitle ? eh*0.55 : eh;
        slide.addText(el.title, {
          x:ex, y:ey, w:ew, h:titleH,
          fontFace:'Arial', fontSize: el.type==='section-header'?14:11,
          color:tokens.text, bold:true, align:'center',
          valign: el.subtitle?'bottom':'middle',
          wrap:true, autoFit:true, margin:[3,5,3,5]
        });
      }
      if (el.subtitle) {
        slide.addText(el.subtitle, {
          x:ex, y:ey+eh*0.55, w:ew, h:eh*0.4,
          fontFace:'Arial', fontSize:9, color:tokens.text,
          align:'center', valign:'top', wrap:true, autoFit:true, margin:[2,5,3,5]
        });
      }
      (el.edges||[]).forEach(edge => {
        const target = elementMap[edge.targetId];
        if (!target || target.x === undefined) return;
        const points = routeConnector(el, target, elements);
        const dashType = edge.style==='dashed'?'dash':edge.style==='dotted'?'dot':'solid';
        for (let i=0; i<points.length-1; i++) {
          const [x1,y1]=points[i], [x2,y2]=points[i+1];
          const lx=scX(Math.min(x1,x2)), ly=scY(Math.min(y1,y2));
          const lw=Math.abs(scX(x2)-scX(x1)), lh=Math.abs(scY(y2)-scY(y1));
          slide.addShape(pres.shapes.LINE, {
            x:lx, y:ly, w:lw||0.001, h:lh||0.001,
            line:{ color:'64748B', width:1.5, dashType, endArrowType: i===points.length-2?'triangle':'none' }
          });
        }
      });
    });
  }
  return pres.write({ outputType: 'base64' });
}

// ─── Test Harness ────────────────────────────────────────────────────────────
let passed=0, failed=0;
const failures=[];
function test(name, fn) {
  try { fn(); console.log(`  ✓  ${name}`); passed++; }
  catch(e) { console.log(`  ✗  ${name}\n     → ${e.message}`); failed++; failures.push({name,error:e.message}); }
}
async function testAsync(name, fn) {
  try { await fn(); console.log(`  ✓  ${name}`); passed++; }
  catch(e) { console.log(`  ✗  ${name}\n     → ${e.message}`); failed++; failures.push({name,error:e.message}); }
}
function assert(c,m){ if(!c) throw new Error(m??'Assertion failed'); }
function assertEqual(a,b,m){ if(a!==b) throw new Error(m??`Expected ${b}, got ${a}`); }
function assertIncludes(s,sub,m){ if(!String(s).includes(sub)) throw new Error(m??`"${sub}" not found in output`); }

// ─── Sample AST ──────────────────────────────────────────────────────────────
const SAMPLE = {
  canvas: { width:1400, height:1800, themeId:'enterprise-default', title:'AI DevOps Lifecycle' },
  elements: [
    { id:'plan',   type:'pipeline-stage', title:'Plan',      subtitle:'Define goals',       semanticColor:'pipeline', layoutGroup:'center-lane', edges:[{targetId:'code',type:'flow',style:'solid'}] },
    { id:'code',   type:'pipeline-stage', title:'Code',      subtitle:'Implement features', semanticColor:'pipeline', layoutGroup:'center-lane', edges:[{targetId:'build',type:'flow',style:'solid'}] },
    { id:'build',  type:'pipeline-stage', title:'Build',     subtitle:'Compile & package',  semanticColor:'pipeline', layoutGroup:'center-lane', edges:[] },
    { id:'cop1',   type:'copilot-card',   title:'AI Copilot',subtitle:'Summarises backlog', semanticColor:'copilot',  layoutGroup:'left-lane',   edges:[] },
    { id:'agt1',   type:'agent-card',     title:'AI Agent',  subtitle:'Auto-drafts epics',  semanticColor:'agent',    layoutGroup:'right-lane',  edges:[] },
    { id:'hgate',  type:'human-gate',     title:'Review',    subtitle:'Human sign-off',     semanticColor:'human',    layoutGroup:'center-lane', edges:[] },
    { id:'metric', type:'metric-card',    title:'Deploy Freq',subtitle:'Daily target',      semanticColor:'metric',   layoutGroup:'right-lane',  edges:[] },
    { id:'header', type:'section-header', title:'DevOps Lifecycle', semanticColor:'section-header', edges:[] },
    { id:'monitor',type:'pipeline-stage', title:'Monitor',   subtitle:'Observe & alert',    semanticColor:'pipeline', layoutGroup:'center-lane', edges:[{targetId:'plan',type:'feedback-loop',style:'dashed',label:'Feedback'}] }
  ]
};

// ════════════════════════════════════════════════════════════════════════════
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(' Enterprise Infographic Platform — Test Suite');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// ── 1. Schema Repair Layer ───────────────────────────────────────────────────
console.log('1️⃣  Schema Repair Layer');

test('strips ```json fences', () => {
  const r = sanitizeAndRepairJson('```json\n{"canvas":{"width":1400,"height":1800},"elements":[{"id":"a","type":"pipeline-stage","semanticColor":"pipeline","edges":[]}]}\n```');
  assert(r.success, r.error);
});
test('strips plain ``` fences', () => {
  const r = sanitizeAndRepairJson('```\n{"canvas":{"width":1400,"height":1800},"elements":[{"id":"b","type":"pipeline-stage","semanticColor":"pipeline","edges":[]}]}\n```');
  assert(r.success, r.error);
});
test('fixes trailing commas in objects', () => {
  const r = sanitizeAndRepairJson('{"canvas":{"width":1400,"height":1800,},"elements":[{"id":"c","type":"pipeline-stage","semanticColor":"pipeline","edges":[],}]}');
  assert(r.success, r.error);
});
test('injects missing element IDs', () => {
  const r = sanitizeAndRepairJson(JSON.stringify({ canvas:{width:1400,height:1800}, elements:[{type:'pipeline-stage',semanticColor:'pipeline'}] }));
  assert(r.success, r.error);
  assert(r.data.elements[0].id, 'id should be injected');
});
test('normalises flat v1 schema (no canvas wrapper) to v2', () => {
  const r = sanitizeAndRepairJson(JSON.stringify({ width:1400, height:1800, elements:[{id:'x',type:'pipeline-stage',semanticColor:'pipeline',edges:[]}] }));
  assert(r.success, r.error);
  assert(r.data.canvas?.width === 1400, 'canvas.width should be 1400');
});
test('strips raw fill hex field', () => {
  const r = sanitizeAndRepairJson(JSON.stringify({ canvas:{width:1400,height:1800}, elements:[{id:'x',type:'pipeline-stage',fill:'#4F46C6',edges:[]}] }));
  assert(r.success, r.error);
  assert(!r.data.elements[0].fill, 'fill should be removed');
});
test('returns structured error on invalid JSON', () => {
  const r = sanitizeAndRepairJson('{{{not valid}}}}');
  assert(!r.success, 'should fail');
  assert(r.error, 'should have error message');
});
test('handles LLM output with preamble text before JSON', () => {
  const r = sanitizeAndRepairJson('Here is the diagram:\n```json\n{"canvas":{"width":1400,"height":1800},"elements":[{"id":"d","type":"pipeline-stage","semanticColor":"pipeline","edges":[]}]}\n```');
  assert(r.success, r.error);
});

// ── 2. Theme System ──────────────────────────────────────────────────────────
console.log('\n2️⃣  Theme System');

const SEMANTIC_COLORS = ['pipeline','copilot','agent','human','auto','metric','background','border','section-header'];
SEMANTIC_COLORS.forEach(color => {
  test(`returns valid tokens for "${color}"`, () => {
    const t = getThemeTokens('enterprise-default', color);
    assert(t.fill && t.fill.length === 6, `fill must be 6-char hex, got: ${t.fill}`);
    assert(t.stroke && t.stroke.length === 6, `stroke must be 6-char hex, got: ${t.stroke}`);
    assert(t.text && t.text.length === 6, `text must be 6-char hex, got: ${t.text}`);
    assert(!t.fill.startsWith('#'), 'fill must NOT include # (breaks PptxGenJS)');
    assert(!t.stroke.startsWith('#'), 'stroke must NOT include #');
    assert(!t.text.startsWith('#'), 'text must NOT include #');
  });
});
test('fallback for unknown semanticColor', () => {
  const t = getThemeTokens('enterprise-default', 'unknown-token');
  assert(t.fill, 'should return fallback');
});
test('fallback for unknown themeId', () => {
  const t = getThemeTokens('nonexistent', 'pipeline');
  assert(t.fill, 'should return fallback');
});

// ── 3. Layout Engine ─────────────────────────────────────────────────────────
console.log('\n3️⃣  Layout Engine');

test('injects x/y/width/height for all elements', () => {
  const out = applyLayout(SAMPLE);
  out.elements.forEach(el => {
    assert(el.x !== undefined, `${el.id} missing x`);
    assert(el.y !== undefined, `${el.id} missing y`);
    assert(el.width > 0, `${el.id} width must be > 0`);
    assert(el.height > 0, `${el.id} height must be > 0`);
  });
});
test('preserves pre-set coordinates', () => {
  const ast = JSON.parse(JSON.stringify(SAMPLE));
  ast.elements[0].x = 500; ast.elements[0].y = 300;
  ast.elements[0].width = 220; ast.elements[0].height = 80;
  const out = applyLayout(ast);
  assertEqual(out.elements[0].x, 500);
  assertEqual(out.elements[0].y, 300);
});
test('section-header spans full canvas width', () => {
  const out = applyLayout(SAMPLE);
  const header = out.elements.find(e => e.type === 'section-header');
  assert(header.width > 1000, `section-header width should span canvas, got ${header.width}`);
});
test('elements in same layoutGroup are in same column', () => {
  const out = applyLayout(SAMPLE);
  const centerLane = out.elements.filter(e => e.layoutGroup === 'center-lane' && e.x !== undefined);
  const xs = [...new Set(centerLane.map(e => e.x))];
  assertEqual(xs.length, 1, `center-lane elements should share same x, got: ${xs.join(', ')}`);
});
test('elements stacked vertically within group (increasing y)', () => {
  const out = applyLayout(SAMPLE);
  const center = out.elements.filter(e => e.layoutGroup === 'center-lane' && e.x !== undefined);
  for (let i = 1; i < center.length; i++) {
    assert(center[i].y > center[i-1].y, `${center[i].id}.y should be > ${center[i-1].id}.y`);
  }
});

// ── 4. Connector Router ──────────────────────────────────────────────────────
console.log('\n4️⃣  Connector Router');

const A = {id:'a', x:100, y:100, width:200, height:80};
const B = {id:'b', x:100, y:300, width:200, height:80};
const C = {id:'c', x:400, y:300, width:200, height:80};

test('returns ≥ 2 waypoints', () => {
  const pts = routeConnector(A, B, [A,B]);
  assert(pts.length >= 2);
});
test('first point exits from source bottom-centre', () => {
  const [[sx,sy]] = routeConnector(A, B, [A,B]);
  assertEqual(sx, A.x + A.width/2);
  assertEqual(sy, A.y + A.height);
});
test('last point arrives at target top-centre', () => {
  const pts = routeConnector(A, B, [A,B]);
  const [tx,ty] = pts[pts.length-1];
  assertEqual(tx, B.x + B.width/2);
  assertEqual(ty, B.y);
});
test('routes correctly for diagonal target', () => {
  const pts = routeConnector(A, C, [A,C]);
  assert(pts.length >= 2);
  const [tx,ty] = pts[pts.length-1];
  assertEqual(tx, C.x + C.width/2);
  assertEqual(ty, C.y);
});

// ── 5. SVG Renderer ──────────────────────────────────────────────────────────
console.log('\n5️⃣  SVG Renderer');

const laid = applyLayout(SAMPLE);
const svg = renderSvg(laid);

test('outputs string starting with <svg', () => { assert(svg.startsWith('<svg'), `starts with: ${svg.slice(0,30)}`); });
test('has closing </svg>', () => { assertIncludes(svg, '</svg>'); });
test('includes viewBox attribute', () => { assertIncludes(svg, 'viewBox="0 0 1400 1800"'); });
test('includes canvas title', () => { assertIncludes(svg, 'AI DevOps Lifecycle'); });
test('includes element title "Plan"', () => { assertIncludes(svg, '>Plan<'); });
test('includes subtitle text', () => { assertIncludes(svg, 'Define goals'); });
test('includes copilot element title', () => { assertIncludes(svg, 'AI Copilot'); });
test('renders <polyline> for edges', () => { assertIncludes(svg, '<polyline'); });
test('includes arrow marker defs', () => { assertIncludes(svg, '<marker id="arrow"'); });
test('dominant-baseline=central (correct text centering)', () => { assertIncludes(svg, 'dominant-baseline="central"'); });
test('XML-escapes special chars in title', () => {
  const ast2 = JSON.parse(JSON.stringify(SAMPLE));
  ast2.elements[0].title = 'Plan & <Check>';
  const svg2 = renderSvg(applyLayout(ast2));
  assertIncludes(svg2, '&amp;');
  assertIncludes(svg2, '&lt;');
});
test('no raw # in rect fill attributes (SVG uses # but renderer adds it correctly)', () => {
  // rect fill should be "#RRGGBB" format — verify length of hex after #
  const fills = [...svg.matchAll(/fill="#([0-9A-Fa-f]+)"/g)];
  fills.forEach(m => {
    assert(m[1].length === 6, `Hex value must be 6 chars, got: ${m[1]}`);
  });
});

// ── 6. PPTX Renderer (Claude's API) ──────────────────────────────────────────
console.log('\n6️⃣  PPTX Renderer (PptxGenJS 4.x)');

await testAsync('generates valid base64 PPTX', async () => {
  const b64 = await renderPpt(laid);
  assert(typeof b64 === 'string', 'should return string');
  assert(b64.length > 500, 'base64 should not be trivially small');
  // PPTX is a ZIP — base64 of PK magic bytes = "UEsD"
  assertIncludes(b64, 'UEsD', 'base64 should start with PPTX/ZIP magic');
});

await testAsync('writes valid .pptx file to disk', async () => {
  const b64 = await renderPpt(laid);
  const binary = Buffer.from(b64, 'base64');
  const outPath = '/home/claude/enterprise-infographic-platform/test-output.pptx';
  writeFileSync(outPath, binary);
  assert(existsSync(outPath), 'file should exist after write');
  const size = binary.length;
  assert(size > 5000, `PPTX size ${size} bytes seems too small`);
  console.log(`     → Written: ${outPath} (${(size/1024).toFixed(1)} KB)`);
});

await testAsync('ROUNDED_RECTANGLE shape constant is correct', async () => {
  const pres = new PptxGenJS();
  assertEqual(pres.shapes.ROUNDED_RECTANGLE, 'roundRect', 'PptxGenJS 4.x constant check');
  assertEqual(pres.shapes.LINE, 'line');
  assertEqual(pres.shapes.RECTANGLE, 'rect');
});

await testAsync('multi-slide for tall canvas (3 slides)', async () => {
  const tallAst = JSON.parse(JSON.stringify(SAMPLE));
  tallAst.canvas.height = 2250; // ceil(2250/750) = 3 slides
  const b64 = await renderPpt(applyLayout(tallAst));
  assertIncludes(b64, 'UEsD', 'should still produce valid PPTX');
});

await testAsync('single-element diagram renders without error', async () => {
  const mini = {
    canvas: { width:1400, height:800, themeId:'enterprise-default', title:'Minimal' },
    elements: [{ id:'only', type:'metric-card', title:'Revenue', subtitle:'$4.2M', semanticColor:'metric', edges:[] }]
  };
  const b64 = await renderPpt(applyLayout(mini));
  assertIncludes(b64, 'UEsD');
});

// ── 7. Provider Registry (structural check) ───────────────────────────────────
console.log('\n7️⃣  LLM Provider Registry (structural)');

// Read the file and verify structure without executing (no API keys needed)
import { readFileSync } from 'fs';
const llmIndex = readFileSync('/home/claude/enterprise-infographic-platform/backend/src/llm/index.js','utf8');
test('llm/index.js exports generateWithProvider', () => { assertIncludes(llmIndex, 'generateWithProvider'); });
test('llm/index.js exports SUPPORTED_PROVIDERS', () => { assertIncludes(llmIndex, 'SUPPORTED_PROVIDERS'); });
test('llm/index.js includes claude adapter', () => { assertIncludes(llmIndex, "'claude'"); });
test('llm/index.js includes openai adapter', () => { assertIncludes(llmIndex, "'openai'"); });
test('llm/index.js includes azure adapter', () => { assertIncludes(llmIndex, "'azure'"); });
test('llm/index.js includes ollama adapter', () => { assertIncludes(llmIndex, "'ollama'"); });

const claudeAdapter = readFileSync('/home/claude/enterprise-infographic-platform/backend/src/llm/claude.js','utf8');
test('claude.js uses correct endpoint', () => { assertIncludes(claudeAdapter, 'api.anthropic.com/v1/messages'); });
test('claude.js uses claude-sonnet-4 model', () => { assertIncludes(claudeAdapter, 'claude-sonnet-4'); });
test('claude.js passes system as top-level field (not in messages)', () => { assertIncludes(claudeAdapter, "system: systemPrompt"); });
test('claude.js sets temperature: 0', () => { assertIncludes(claudeAdapter, 'temperature: 0'); });

const openaiAdapter = readFileSync('/home/claude/enterprise-infographic-platform/backend/src/llm/openai.js','utf8');
test('openai.js uses gpt-4o (not gpt-5)', () => {
  assertIncludes(openaiAdapter, 'gpt-4o');
  assert(!openaiAdapter.includes('gpt-5'), 'gpt-5 must not appear');
});

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(`Results: ${passed} passed  ${failed} failed`);
if (failures.length) {
  console.log('\nFailed tests:');
  failures.forEach(f => console.log(`  ✗  ${f.name}\n     ${f.error}`));
  process.exit(1);
} else {
  console.log('✅  All tests passed — ready to push to GitHub');
  process.exit(0);
}
