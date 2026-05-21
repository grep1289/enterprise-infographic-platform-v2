// backend/src/renderer/svgRenderer.js
import { getThemeTokens } from '../theme/enterpriseTheme.js';
import { routeConnector } from './connectorRouter.js';

/**
 * Render a validated, layout-complete AST as an SVG string.
 * @param {object} ast
 * @returns {string} SVG markup
 */
export function renderSvg(ast) {
  const { canvas, elements } = ast;
  const { width, height, themeId } = canvas;

  const bg = getThemeTokens(themeId, 'background');
  const elementMap = Object.fromEntries(elements.map(el => [el.id, el]));

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" ` +
    `width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">`;

  // Arrow marker definition
  svg += `<defs>
    <marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#64748B"/>
    </marker>
    <marker id="arrow-dashed" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#94A3B8"/>
    </marker>
  </defs>`;

  // Background
  svg += `<rect width="${width}" height="${height}" fill="#${bg.fill}"/>`;

  // Canvas title
  if (canvas.title) {
    svg += `<text x="${width / 2}" y="22" text-anchor="middle" ` +
      `font-family="Arial, sans-serif" font-size="18" font-weight="bold" ` +
      `fill="#${bg.text}">${escapeXml(canvas.title)}</text>`;
  }

  // Render shapes (skip connector type — rendered via edges)
  elements.forEach(el => {
    if (el.type === 'connector') return;
    if (el.x === undefined) return; // skip unpositioned

    const tokens = getThemeTokens(themeId, el.semanticColor);
    const cx = el.x + el.width / 2;
    const titleY = el.subtitle
      ? el.y + el.height * 0.38
      : el.y + el.height / 2;
    const subtitleY = el.y + el.height * 0.65;

    const rx = el.type === 'section-header' ? 6 : 10;

    svg += `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" ` +
      `rx="${rx}" fill="#${tokens.fill}" stroke="#${tokens.stroke}" stroke-width="1.5"/>`;

    if (el.title) {
      const fontSize = el.type === 'section-header' ? 15 : 12;
      svg += `<text x="${cx}" y="${titleY}" text-anchor="middle" ` +
        `dominant-baseline="central" ` +
        `font-family="Arial, sans-serif" font-size="${fontSize}" ` +
        `font-weight="bold" fill="#${tokens.text}">${escapeXml(el.title)}</text>`;
    }

    if (el.subtitle) {
      svg += `<text x="${cx}" y="${subtitleY}" text-anchor="middle" ` +
        `dominant-baseline="central" ` +
        `font-family="Arial, sans-serif" font-size="10" ` +
        `fill="#${tokens.text}" opacity="0.82">${escapeXml(el.subtitle)}</text>`;
    }
  });

  // Render edges / connectors
  elements.forEach(el => {
    if (!el.edges || el.edges.length === 0) return;
    if (el.x === undefined) return;

    el.edges.forEach(edge => {
      const target = elementMap[edge.targetId];
      if (!target || target.x === undefined) return;

      const points = routeConnector(el, target, elements);
      const pointStr = points.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      const dashArray = edge.style === 'dashed' ? '6,4'
        : edge.style === 'dotted' ? '2,3' : 'none';
      const marker = edge.style === 'dashed' ? 'url(#arrow-dashed)' : 'url(#arrow)';

      svg += `<polyline points="${pointStr}" fill="none" stroke="#64748B" ` +
        `stroke-width="1.5" stroke-dasharray="${dashArray}" ` +
        `marker-end="${marker}"/>`;

      if (edge.label) {
        const mid = points[Math.floor(points.length / 2)];
        svg += `<text x="${mid[0]}" y="${mid[1] - 6}" text-anchor="middle" ` +
          `font-family="Arial, sans-serif" font-size="10" fill="#64748B">${escapeXml(edge.label)}</text>`;
      }
    });
  });

  svg += '</svg>';
  return svg;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
