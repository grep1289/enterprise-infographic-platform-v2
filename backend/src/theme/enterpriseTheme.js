// backend/src/theme/enterpriseTheme.js
// All hex values live HERE. LLMs use semanticColor tokens only.

export const themes = {
  'enterprise-default': {
    pipeline:   { fill: '4F46C6', stroke: '3730A3', text: 'FFFFFF' },
    copilot:    { fill: '00897B', stroke: '00695C', text: 'FFFFFF' },
    agent:      { fill: 'D97706', stroke: 'B45309', text: 'FFFFFF' },
    human:      { fill: 'A63A1E', stroke: '7F2D17', text: 'FFFFFF' },
    auto:       { fill: '5B9F3A', stroke: '3D7A25', text: 'FFFFFF' },
    metric:     { fill: '1E40AF', stroke: '1E3A8A', text: 'FFFFFF' },
    background: { fill: 'F1F5F9', stroke: 'CBD5E1', text: '0F172A' },
    border:     { fill: 'FFFFFF', stroke: 'CBD5E1', text: '334155' },
    'section-header': { fill: '1E293B', stroke: '0F172A', text: 'FFFFFF' }
  },
  'bfsi': {
    pipeline:   { fill: '1D4ED8', stroke: '1E3A8A', text: 'FFFFFF' },
    copilot:    { fill: '0F766E', stroke: '134E4A', text: 'FFFFFF' },
    agent:      { fill: 'B45309', stroke: '92400E', text: 'FFFFFF' },
    human:      { fill: '9F1239', stroke: '881337', text: 'FFFFFF' },
    auto:       { fill: '15803D', stroke: '14532D', text: 'FFFFFF' },
    metric:     { fill: '7C3AED', stroke: '5B21B6', text: 'FFFFFF' },
    background: { fill: 'F8FAFC', stroke: 'E2E8F0', text: '0F172A' },
    border:     { fill: 'FFFFFF', stroke: 'CBD5E1', text: '334155' },
    'section-header': { fill: '0C1B33', stroke: '0C1B33', text: 'FFFFFF' }
  }
};

/**
 * Get theme color tokens for a given semantic color.
 * @param {string} themeId
 * @param {string} semanticColor
 * @returns {{ fill: string, stroke: string, text: string }}
 */
export function getThemeTokens(themeId, semanticColor) {
  const theme = themes[themeId] ?? themes['enterprise-default'];
  // special: section-header type maps to its own token
  return theme[semanticColor]
    ?? theme['pipeline']
    ?? themes['enterprise-default']['pipeline'];
}
