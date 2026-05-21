// backend/src/renderer/coordinateMapper.js

/**
 * Build scale functions for mapping canvas pixel coords → slide inches.
 * @param {object} canvas  - { width, height }
 * @param {number} slideW  - slide width in inches
 * @param {number} slideH  - slide height in inches
 * @param {number} yOffset - canvas Y offset (for multi-slide pagination)
 * @param {number} sliceH  - canvas height band per slide
 */
export function buildScalers(canvas, slideW, slideH, yOffset = 0, sliceH = null) {
  const bandH = sliceH ?? canvas.height;
  return {
    x: (px) => (px / canvas.width) * slideW,
    y: (py) => ((py - yOffset) / bandH) * slideH,
    w: (px) => (px / canvas.width) * slideW,
    h: (py) => (py / bandH) * slideH
  };
}

/** Canvas slice height per slide (px). Tall diagrams paginate across slides. */
export const CANVAS_SLICE_H = 750;

/** LAYOUT_WIDE dimensions in inches */
export const SLIDE_W = 13.333;
export const SLIDE_H = 7.5;
