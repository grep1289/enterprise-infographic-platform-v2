// backend/src/layout/layoutEngine.js
// Constraint: everything MUST fit on ONE slide.
// canvas.height is clamped to 900px max before layout.
// Elements are proportionally distributed to fill the available height.

const CANVAS_W   = 1400;
const CANVAS_H   = 900;   // hard single-slide height
const MARGIN     = 40;
const H_GAP      = 50;
const V_GAP_MIN  = 18;    // minimum gap between rows

// Default aspect ratios per type (width:height) — height scaled to fit
const TYPE_W = {
  'pipeline-stage': 260, 'copilot-card': 230, 'agent-card': 230,
  'human-gate': 160,     'metric-card': 210,   'section-header': 999,
  'label': 210,          'feedback-loop': 200,  'connector': 4,
};
const TYPE_ASPECT = {   // natural height given type width
  'pipeline-stage': 88, 'copilot-card': 108, 'agent-card': 108,
  'human-gate': 108,    'metric-card': 88,   'section-header': 56,
  'label': 70,          'feedback-loop': 60,  'connector': 60,
};
const DEFAULT_H = 88;

export function applyLayout(ast) {
  const elements = ast.elements.map(el => ({ ...el }));

  // Clamp canvas to single-slide dimensions
  const canvas = { ...ast.canvas, width: CANVAS_W, height: CANVAS_H };

  const positioned  = elements.filter(el =>
    el.x !== undefined && el.y !== undefined &&
    el.width !== undefined && el.height !== undefined);
  const needsLayout = elements.filter(el =>
    el.x === undefined || el.y === undefined ||
    el.width === undefined || el.height === undefined);

  if (needsLayout.length === 0) return { ...ast, canvas, elements };

  // Separate full-width section headers
  const headers = needsLayout.filter(el => el.type === 'section-header');
  const content  = needsLayout.filter(el => el.type !== 'section-header');

  // Group content by layoutGroup
  const groups = {};
  content.forEach(el => {
    const g = el.layoutGroup ?? 'default';
    (groups[g] = groups[g] || []).push(el);
  });

  const groupNames = Object.keys(groups);
  const numCols    = Math.max(groupNames.length, 1);
  const colWidth   = Math.floor((CANVAS_W - MARGIN * 2 - H_GAP * (numCols - 1)) / numCols);

  // Header area
  let headerBottom = MARGIN;
  headers.forEach(el => {
    el.x      = MARGIN;
    el.y      = headerBottom;
    el.width  = CANVAS_W - MARGIN * 2;
    el.height = TYPE_ASPECT['section-header'];
    headerBottom += el.height + V_GAP_MIN;
  });

  const contentStartY  = headerBottom;
  const contentHeight  = CANVAS_H - contentStartY - MARGIN;

  // Calculate height budget per row
  // Find the tallest column (most elements) — that drives row count
  const maxRows = Math.max(...groupNames.map(g => groups[g].length), 1);

  // Distribute height evenly, respecting a minimum
  const totalGap  = V_GAP_MIN * (maxRows - 1);
  const rowH      = Math.max(
    Math.floor((contentHeight - totalGap) / maxRows),
    50   // absolute minimum 50px per row
  );
  const vGap = maxRows > 1
    ? Math.floor((contentHeight - rowH * maxRows) / (maxRows - 1))
    : 0;

  // Place each column
  groupNames.forEach((groupName, colIndex) => {
    const colX = MARGIN + colIndex * (colWidth + H_GAP);
    const col  = groups[groupName];

    col.forEach((el, rowIndex) => {
      const naturalH = TYPE_ASPECT[el.type] ?? DEFAULT_H;
      // Scale element height proportionally to rowH, capping at rowH
      const elH = Math.min(naturalH, rowH);
      // Centre element vertically within its row slot
      const rowTopY = contentStartY + rowIndex * (rowH + vGap);
      const offsetY = Math.floor((rowH - elH) / 2);

      el.x      = colX;
      el.y      = rowTopY + offsetY;
      el.width  = el.type === 'section-header'
                  ? CANVAS_W - MARGIN * 2
                  : Math.min(TYPE_W[el.type] ?? 220, colWidth);
      el.height = elH;
    });
  });

  // Merge back in original order
  const idToEl = Object.fromEntries(
    [...positioned, ...needsLayout].map(el => [el.id, el])
  );
  return { ...ast, canvas, elements: ast.elements.map(el => idToEl[el.id] ?? el) };
}
