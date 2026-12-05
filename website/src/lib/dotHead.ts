// The ant head of Ant's icon (`marca/ant-icono.svg`) drawn with text dots, like ASCII art: each
// cell of a grid is a «•» if the head covers it fully, a «·» if it covers it partly (the edge) or
// a space. The shapes are the icon's (the bent antennae, the head, the eyes and the mandibles) in
// its same coordinates, computed by hand with simple geometry so they work the same when building
// the website (the still frame, without JavaScript) and in the browser, where `Home.astro`
// animates them: the head tilts and breathes, each antenna moves at its own pace, the eyes blink
// and the mandibles open a little.

type Point = [number, number];

/** How the head is at a moment: angles in degrees (positive, clockwise) and offsets in icon units. */
export interface HeadPose {
  tilt: number;
  ascent: number;
  leftAntenna: number;
  rightAntenna: number;
  /** 0 with the eyes open, 1 closed. */
  eyelid: number;
  mandibles: number;
}

/** The grid covers this part of the icon (in its units), with room for the head to move without leaving it. */
const GRID_ORIGIN: Point = [15, 1.5];
const CELL_SIDE = 1.0;
export const HEAD_COLUMNS = 34;
export const HEAD_ROWS = 30;
/** Samples per side inside each cell, to know how much the head covers it. */
const SAMPLES_PER_SIDE = 3;

// ── The icon's shapes ──

/** Points of a quadratic Bézier curve, without the first one. */
function sampleQuadratic(from: Point, control: Point, until: Point, amount: number): Point[] {
  const points: Point[] = [];
  for (let i = 1; i <= amount; i++) {
    const t = i / amount, rest = 1 - t;
    points.push([
      rest * rest * from[0] + 2 * rest * t * control[0] + t * t * until[0],
      rest * rest * from[1] + 2 * rest * t * control[1] + t * t * until[1],
    ]);
  }
  return points;
}

/** Outline of the head: `M21 16Q32 11 43 16Q44 22 38.5 25Q32 28 25.5 25Q20 22 21 16Z`. */
const HEAD_OUTLINE: Point[] = [
  [21, 16],
  ...sampleQuadratic([21, 16], [32, 11], [43, 16], 16),
  ...sampleQuadratic([43, 16], [44, 22], [38.5, 25], 12),
  ...sampleQuadratic([38.5, 25], [32, 28], [25.5, 25], 12),
  ...sampleQuadratic([25.5, 25], [20, 22], [21, 16], 12),
];
/** Antennae (3.5 stroke): `M28.5 15L26 8L20.5 6` and its mirror. They turn from their base. */
const LEFT_ANTENNA: Point[] = [[28.5, 15], [26, 8], [20.5, 6]];
const RIGHT_ANTENNA: Point[] = [[35.5, 15], [38, 8], [43.5, 6]];
const ANTENNA_HALF_THICKNESS = 1.75;
/** Mandibles (2.4 stroke): `M28 24.5Q27.5 28.5 30.6 29` and its mirror. They turn from where they leave the head. */
const LEFT_MANDIBLE: Point[] = [[28, 24.5], ...sampleQuadratic([28, 24.5], [27.5, 28.5], [30.6, 29], 10)];
const RIGHT_MANDIBLE: Point[] = [[36, 24.5], ...sampleQuadratic([36, 24.5], [36.5, 28.5], [33.4, 29], 10)];
const MANDIBLE_HALF_THICKNESS = 1.2;
/** Eyes: round holes in the head (a bit bigger than in the icon, so they show with dots). */
const EYES: Point[] = [[26, 18.5], [38, 18.5]];
const EYE_RADIUS = 1.7;
/** Point the head tilts on: at the bottom center, as if turning on the neck. */
const NECK: Point = [32, 26];

/** `point` rotated `degrees` around `center`. */
function rotate([x, y]: Point, degrees: number, [centerX, centerY]: Point): Point {
  const radians = (degrees * Math.PI) / 180;
  const cosine = Math.cos(radians), sine = Math.sin(radians);
  const dx = x - centerX, dy = y - centerY;
  return [centerX + dx * cosine - dy * sine, centerY + dx * sine + dy * cosine];
}

/** Whether `point` is inside the polygon (even-odd rule). */
function isInsidePolygon([x, y]: Point, polygon: Point[]): boolean {
  let isInside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) isInside = !isInside;
  }
  return isInside;
}

/** Whether `point` is closer than `maxDistance` to the polyline (a stroke with round ends). */
function isNearLine([x, y]: Point, line: Point[], maxDistance: number): boolean {
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const squaredLength = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / squaredLength));
    if ((x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2 <= maxDistance ** 2) return true;
  }
  return false;
}

/** Whether the head, in that pose, covers `point` (in icon units). */
function coversHead(point: Point, pose: HeadPose): boolean {
  // The point is taken to where it would be with the head still (the inverse transformation).
  const inHead = rotate([point[0], point[1] - pose.ascent], -pose.tilt, NECK);
  if (isInsidePolygon(inHead, HEAD_OUTLINE)) {
    const eyeOpen = 1 - pose.eyelid;
    const isInEye = EYES.some(([eyeX, eyeY]) => {
      if (eyeOpen < 0.05) return false;
      const eyeHeight = EYE_RADIUS * eyeOpen;
      return ((inHead[0] - eyeX) / EYE_RADIUS) ** 2 + ((inHead[1] - eyeY) / eyeHeight) ** 2 <= 1;
    });
    if (!isInEye) return true;
  }
  if (isNearLine(rotate(inHead, -pose.leftAntenna, LEFT_ANTENNA[0]), LEFT_ANTENNA, ANTENNA_HALF_THICKNESS)) return true;
  if (isNearLine(rotate(inHead, -pose.rightAntenna, RIGHT_ANTENNA[0]), RIGHT_ANTENNA, ANTENNA_HALF_THICKNESS)) return true;
  // The mandibles open outwards: the left turns counterclockwise and the right clockwise.
  if (isNearLine(rotate(inHead, pose.mandibles, LEFT_MANDIBLE[0]), LEFT_MANDIBLE, MANDIBLE_HALF_THICKNESS)) return true;
  return isNearLine(rotate(inHead, -pose.mandibles, RIGHT_MANDIBLE[0]), RIGHT_MANDIBLE, MANDIBLE_HALF_THICKNESS);
}

/** The head in that pose as text: one line per grid row, all the same length. */
export function drawHeadWithDots(pose: HeadPose): string {
  const rows: string[] = [];
  for (let row = 0; row < HEAD_ROWS; row++) {
    let text = '';
    for (let column = 0; column < HEAD_COLUMNS; column++) {
      let coveredSamples = 0;
      for (let i = 0; i < SAMPLES_PER_SIDE; i++) {
        for (let j = 0; j < SAMPLES_PER_SIDE; j++) {
          const x = GRID_ORIGIN[0] + (column + (i + 0.5) / SAMPLES_PER_SIDE) * CELL_SIDE;
          const y = GRID_ORIGIN[1] + (row + (j + 0.5) / SAMPLES_PER_SIDE) * CELL_SIDE;
          if (coversHead([x, y], pose)) coveredSamples++;
        }
      }
      const coverage = coveredSamples / (SAMPLES_PER_SIDE * SAMPLES_PER_SIDE);
      text += coverage >= 0.55 ? '•' : coverage >= 0.2 ? '·' : ' ';
    }
    rows.push(text);
  }
  return rows.join('\n');
}

/** The still head, as in the icon: the frame seen without JavaScript or without animations. */
export const ICON_POSE: HeadPose = { tilt: 0, ascent: 0, leftAntenna: 0, rightAntenna: 0, eyelid: 0, mandibles: 0 };

/** How long a blink lasts and how often it blinks, in seconds. */
const BLINK_DURATION = 0.22;
const SECONDS_BETWEEN_BLINKS = 4.3;

/**
 * The head's pose `seconds` after starting: slow periodic movements with different rhythms (so it
 * never repeats the same), and a blink now and then. At 0 it's the icon's.
 */
export function poseAt(seconds: number): HeadPose {
  const wave = (period: number, phaseShift = 0) => Math.sin((2 * Math.PI * seconds) / period + phaseShift);
  const inCycle = seconds % SECONDS_BETWEEN_BLINKS;
  const blinkStart = SECONDS_BETWEEN_BLINKS - BLINK_DURATION;
  const eyelid = inCycle < blinkStart ? 0 : Math.sin(((inCycle - blinkStart) / BLINK_DURATION) * Math.PI);
  return {
    tilt: 6 * wave(5.2),
    ascent: 0.5 * wave(2.6, Math.PI),
    // The antennae feel around: a slow sway with a tremble on top, different on each one.
    leftAntenna: 9 * wave(2.1) + 3 * wave(0.7, 1),
    rightAntenna: -9 * wave(2.4, 0.8) - 3 * wave(0.8, 2),
    eyelid,
    mandibles: 7 * Math.max(0, wave(3.4, -Math.PI / 2)),
  };
}
