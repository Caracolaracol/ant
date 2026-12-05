// Trails across the nest's plane: a line passing through several points and turning with smooth
// curves at each corner, sampled at close points with the distance traveled to each one. Used by
// the home page's track (`anthill.ts`: where the view travels, turning down at the end of each
// floor) and by the tunnel drawing (`dig.ts`: the tunnel's center line).

/** A point on the plane: `[x, y]` in pixels. */
export type Point = [number, number];

/** A sampled trail: its points and the distance traveled from the start to each one. */
export interface Trail {
  points: Point[];
  distances: number[];
  length: number;
}

const distanceBetween = (from: Point, until: Point) => Math.hypot(until[0] - from[0], until[1] - from[1]);

/** Direction from `from` to `to`, of length 1 (or `[0, 0]` if they're the same point). */
function directionBetween(from: Point, until: Point): Point {
  const length = distanceBetween(from, until);
  return length === 0 ? [0, 0] : [(until[0] - from[0]) / length, (until[1] - from[1]) / length];
}

/**
 * Points every `step` pixels (roughly) along the line joining the `vertices`. At each vertex where
 * the line changes direction, the corner is replaced by a curve (quadratic Bézier) that starts and
 * ends `curveRadius` from the vertex, or at half the segment if the segment is shorter.
 */
export function sampleLine(vertices: Point[], curveRadius: number, step: number): Point[] {
  const withoutRepeats = vertices.filter((vertex, i) => i === 0 || distanceBetween(vertices[i - 1], vertex) > 0.5);
  if (withoutRepeats.length < 2) return withoutRepeats.slice();
  const points: Point[] = [withoutRepeats[0]];
  /** Adds the points of a straight line up to `to`, without repeating the starting one. */
  const addStraight = (until: Point) => {
    const from = points[points.length - 1];
    const amount = Math.max(1, Math.ceil(distanceBetween(from, until) / step));
    for (let i = 1; i <= amount; i++) {
      points.push([from[0] + ((until[0] - from[0]) * i) / amount, from[1] + ((until[1] - from[1]) * i) / amount]);
    }
  };
  for (let i = 1; i < withoutRepeats.length - 1; i++) {
    const previous = withoutRepeats[i - 1], corner = withoutRepeats[i], next = withoutRepeats[i + 1];
    const arrivalDirection = directionBetween(previous, corner);
    const departureDirection = directionBetween(corner, next);
    const goesStraight = Math.abs(arrivalDirection[0] * departureDirection[1] - arrivalDirection[1] * departureDirection[0]) < 0.01
      && arrivalDirection[0] * departureDirection[0] + arrivalDirection[1] * departureDirection[1] > 0;
    const clip = goesStraight ? 0 : Math.min(curveRadius, distanceBetween(previous, corner) / 2, distanceBetween(corner, next) / 2);
    if (clip === 0) {
      addStraight(corner);
      continue;
    }
    const curveStart: Point = [corner[0] - arrivalDirection[0] * clip, corner[1] - arrivalDirection[1] * clip];
    const curveEnd: Point = [corner[0] + departureDirection[0] * clip, corner[1] + departureDirection[1] * clip];
    addStraight(curveStart);
    const amount = Math.max(2, Math.ceil((clip * 1.6) / step));
    for (let j = 1; j <= amount; j++) {
      const t = j / amount;
      const rest = 1 - t;
      points.push([
        rest * rest * curveStart[0] + 2 * rest * t * corner[0] + t * t * curveEnd[0],
        rest * rest * curveStart[1] + 2 * rest * t * corner[1] + t * t * curveEnd[1],
      ]);
    }
  }
  addStraight(withoutRepeats[withoutRepeats.length - 1]);
  return points;
}

/** A trail through the `vertices`, with curves at the corners (see `sampleLine`). */
export function createTrail(vertices: Point[], curveRadius: number, step = 4): Trail {
  const points = sampleLine(vertices, curveRadius, step);
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + distanceBetween(points[i - 1], points[i]));
  return { points, distances, length: distances[distances.length - 1] ?? 0 };
}

/** Index of the trail's last point before `distance` (binary search). */
function indexBefore(trail: Trail, distance: number): number {
  let from = 0, until = trail.distances.length - 1;
  while (until - from > 1) {
    const middle = (from + until) >> 1;
    if (trail.distances[middle] <= distance) from = middle;
    else until = middle;
  }
  return from;
}

/** The trail's point at `distance` from its start (between the two nearest sampled points). */
export function trailPoint(trail: Trail, distance: number): Point {
  if (trail.points.length === 0) return [0, 0];
  if (trail.points.length === 1 || distance <= 0) return trail.points[0];
  if (distance >= trail.length) return trail.points[trail.points.length - 1];
  const i = indexBefore(trail, distance);
  const segment = trail.distances[i + 1] - trail.distances[i] || 1;
  const t = (distance - trail.distances[i]) / segment;
  const from = trail.points[i], until = trail.points[i + 1];
  return [from[0] + (until[0] - from[0]) * t, from[1] + (until[1] - from[1]) * t];
}

/** Which way the trail goes at `distance` from its start, of length 1. */
export function trailDirection(trail: Trail, distance: number): Point {
  if (trail.points.length < 2) return [1, 0];
  const i = Math.min(indexBefore(trail, distance), trail.points.length - 2);
  return directionBetween(trail.points[i], trail.points[i + 1]);
}

/** Distance from the trail's start to its point nearest to `point`. */
export function nearestDistance(trail: Trail, point: Point): number {
  let bestDistance = 0, smallestGap = Infinity;
  trail.points.forEach((trailPoint, i) => {
    const gap = distanceBetween(trailPoint, point);
    if (gap < smallestGap) {
      smallestGap = gap;
      bestDistance = trail.distances[i];
    }
  });
  return bestDistance;
}
