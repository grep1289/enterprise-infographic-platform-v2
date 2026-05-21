// backend/src/renderer/connectorRouter.js

/**
 * Compute a Manhattan (orthogonal) path between two elements.
 * Returns an array of [x, y] waypoints.
 *
 * Path shape:
 *   exit from bottom-centre of source →
 *   go down to midpoint Y →
 *   go horizontally to target X →
 *   arrive at top-centre of target
 *
 * If path crosses another element's bounding box, shift the horizontal
 * segment outward by 30px.
 *
 * @param {object} source  - element with x, y, width, height
 * @param {object} target  - element with x, y, width, height
 * @param {object[]} allElements - all elements (for obstacle detection)
 * @returns {[number, number][]}
 */
export function routeConnector(source, target, allElements) {
  const sx = source.x + source.width / 2;
  const sy = source.y + source.height;
  const tx = target.x + target.width / 2;
  const ty = target.y;
  const midY = (sy + ty) / 2;

  // Basic L-shaped path: down → across → down
  let points = [[sx, sy], [sx, midY], [tx, midY], [tx, ty]];

  // Obstacle check: does horizontal segment [sx,midY]→[tx,midY] intersect any element?
  const obstacles = allElements.filter(el =>
    el.id !== source.id && el.id !== target.id &&
    el.x !== undefined && el.y !== undefined
  );

  const minX = Math.min(sx, tx);
  const maxX = Math.max(sx, tx);

  for (const obs of obstacles) {
    if (
      obs.y < midY && obs.y + obs.height > midY &&
      obs.x < maxX && obs.x + obs.width > minX
    ) {
      // Shift horizontal segment downward by 30px to avoid obstacle
      const shiftedY = obs.y + obs.height + 30;
      points = [
        [sx, sy],
        [sx, shiftedY],
        [tx, shiftedY],
        [tx, ty]
      ];
      break;
    }
  }

  return points;
}
