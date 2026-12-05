// The surface outside the anthill (the home page's entrance, `components/Outside.astro`) drawn as a
// dot screen: an even grid of round dots, all the same size and still, on a dark background. The
// only thing that changes is each dot's color. Each dot has a very subtle edge, a bit darker, of
// the dot's same color.
//
// The view is at ground level, next to the anthill's entrance: in front, giant grass the wind
// sways (lower in front of the mound, so the hole shows) and behind it another layer of smaller
// grass; the mound with the anthill's mouth at its foot (dark inwards, with an edge of dug-up soil)
// and tiny ants going in and out; a meadow stretching to the horizon; and far away, two snowy
// mountain ranges lost in the haze, with some low clouds stuck to the hills. Above, the sky with
// the sun or the moon (which also lights, with a faint whitish halo), passing clouds (and their
// shadows crossing the meadow) and stars at night. Only once, shortly after arriving, a green
// mantis walks across from one side to the other behind the front grass.
//
// No area has a single color: each carries soft light and hue noise (`noise`, `layeredNoise`), the
// snow in shadow is bluish, the valleys have haze and each dot varies its tone a little.
//
// The light comes from where the sun is (by day) or the moon (at night, fainter and silvery): each
// thing lights up on the side facing it (the blades, the slopes, the mound, the clouds) and stays
// in shadow on the other, according to where the source is relative to that point (`lightSide`).
// Under the source, the meadow and the grass tips shine in a trail of light (the moon's is
// moonlight on the field).
//
// There are tens of thousands of dots changing every frame, so each one's color is computed by the
// graphics card (WebGL, `DOTS_SHADER`). What doesn't change with time (what's at each place: sky,
// far or near range and its snow, meadow or mound) is computed once per dot when building the grid
// (`createOutsideMap`); the grass, which moves, is decided by the shader for any dot.
//
// It looks as if through a wide-angle lens (`toLens`): the lens center is on the ground, next to the
// mound, and the farther from there, the more what's seen is compressed. That way the horizon
// curves like a dome, the blades at the sides open outwards and more landscape fits. The mound
// hardly changes, so the hole, the title and the tunnel (which are HTML) still line up.
//
// A whole day passes in `CYCLE_SECONDS`: the sun rises behind the mountains, crosses the sky and
// sets; then a short night with stars and the moon. The colors of the sky and of the light on
// everything (pinkish at dawn and dusk, bluish at night) follow the sun's elevation. The cycle
// starts at the visitor's time of day (`phaseByHour`).

type Color = [number, number, number];

/** Seconds a whole day lasts, with its night. */
export const CYCLE_SECONDS = 120;
/** Part of the cycle with the sun up; the rest is night. */
const SUNNY_PART = 0.8;
/** Height of the horizon (the far range's base), from 0 (top) to 1 (the ground): the sun rises and sets there. */
const HORIZON = 0.62;
/** Distance between a dot and the next one on the grid, in pixels. */
const GRID_STEP = 7;
/** Diameter of each dot, in fractions of the step: they almost touch, and between them it's dark. */
const DOT_DIAMETER = 0.92;
/** What shows between dots (from 0 to 1): almost black, the same tone as the chambers. */
const COLOR_BETWEEN_DOTS = [0.07, 0.07, 0.08] as const;

/**
 * How much the wide-angle lens curves: at a place `r` sky heights from the lens center (the ground,
 * in the middle), what's at `r · (1 + WIDE_ANGLE · r²)` is seen. 0 would be a view without a lens.
 */
const WIDE_ANGLE = 0.34;
/** What's seen at screen (x, y) through the lens: the landscape place that falls there. */
const toLens = (x: number, y: number, width: number, height: number): [number, number] => {
  const dx = x - width / 2, dy = y - height;
  const howMuch = 1 + WIDE_ANGLE * ((dx * dx + dy * dy) / (height * height));
  return [width / 2 + dx * howMuch, height + dy * howMuch];
};

/**
 * The inverse of `toLens`: where a landscape place (x, y) shows on the screen, and how much what's
 * seen shrinks there (to draw the sun and the moon almost round, without the lens stretching them).
 * It's found by successive approximations, which converge fast with this lens.
 */
const fromLens = (x: number, y: number, width: number, height: number): [number, number, number] => {
  const centerX = width / 2, centerY = height;
  let onScreenX = x, onScreenY = y, howMuch = 1;
  for (let i = 0; i < 16; i++) {
    const dx = onScreenX - centerX, dy = onScreenY - centerY;
    howMuch = 1 + WIDE_ANGLE * ((dx * dx + dy * dy) / (height * height));
    onScreenX = centerX + (x - centerX) / howMuch;
    onScreenY = centerY + (y - centerY) / howMuch;
  }
  return [onScreenX, onScreenY, howMuch];
};
/**
 * How much the lens deforms the discs of the sun and the moon: 0 leaves them round and 1 stretches
 * them like everything else. A little, so the lens shows without them looking oval.
 */
const DISC_DISTORTION = 0.3;

/** What's at each dot (the same numbers in the shader). The shader decides the grass. */
const LAYER = { sky: 0, farRange: 1, nearRange: 2, meadow: 3, mound: 5 } as const;

/** Colors of the sky and the light at a time of day. */
interface Palette {
  sky: Color;
  horizon: Color;
  light: Color;
  /** How much light there is: 1 at noon, little at night. */
  ambient: number;
}
const DAY_PALETTE: Palette = { sky: [56, 134, 210], horizon: [204, 234, 248], light: [255, 250, 236], ambient: 1.1 };
const DAWN_PALETTE: Palette = { sky: [70, 80, 152], horizon: [247, 168, 122], light: [255, 184, 136], ambient: 0.86 };
const NIGHT_PALETTE: Palette = { sky: [8, 12, 34], horizon: [30, 40, 82], light: [130, 150, 210], ambient: 0.34 };
/** The sun's color at the edge of its disc (the center is almost white) and in the halo: golden up high, reddish orange when rising and setting. */
const SUN_COLOR: Color = [255, 208, 96];
const LOW_SUN_COLOR: Color = [255, 112, 38];
/** The color of direct light: the sun's, warm white up high and orange when rising and setting; the moon's, silvery. */
const SUNLIGHT: Color = [255, 242, 214];
const LOW_SUNLIGHT: Color = [255, 150, 82];
const MOONLIGHT: Color = [196, 212, 255];

const mix = (from: Color, until: Color, howMuch: number): Color => [
  from[0] + (until[0] - from[0]) * howMuch,
  from[1] + (until[1] - from[1]) * howMuch,
  from[2] + (until[2] - from[2]) * howMuch,
];
const mixPalettes = (from: Palette, until: Palette, howMuch: number): Palette => ({
  sky: mix(from.sky, until.sky, howMuch),
  horizon: mix(from.horizon, until.horizon, howMuch),
  light: mix(from.light, until.light, howMuch),
  ambient: from.ambient + (until.ambient - from.ambient) * howMuch,
});
const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

/** Random numbers with a fixed seed (mulberry32): the mountains and the dots always come out the same. */
function createRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The point of the cycle (from 0 to 1) matching the visitor's time: the sun rises at 6 and sets at
 * 18; the night (from 18 to 6) takes the final part of the cycle.
 */
export function phaseByHour(date: Date): number {
  const hours = date.getHours() + date.getMinutes() / 60;
  if (hours >= 6 && hours < 18) return ((hours - 6) / 12) * SUNNY_PART;
  const nightHours = (hours - 18 + 24) % 24;
  return SUNNY_PART + (nightHours / 12) * (1 - SUNNY_PART);
}

/** Where the sun and the moon are, and the sky's colors, at a point of the cycle. */
function timeOfDay(phase: number) {
  const inCycle = ((phase % 1) + 1) % 1;
  let sunElevation: number, sunProgress: number, moonElevation = -1, moonProgress = 0;
  if (inCycle < SUNNY_PART) {
    sunProgress = inCycle / SUNNY_PART;
    sunElevation = Math.sin(Math.PI * sunProgress);
  } else {
    moonProgress = (inCycle - SUNNY_PART) / (1 - SUNNY_PART);
    moonElevation = Math.sin(Math.PI * moonProgress);
    sunProgress = moonProgress < 0.5 ? 1 : 0;
    sunElevation = -moonElevation;
  }
  // The colors follow the sun's elevation: night, dawn (or dusk) and day.
  const palette = sunElevation >= 0.35 ? DAY_PALETTE
    : sunElevation >= 0 ? mixPalettes(DAWN_PALETTE, DAY_PALETTE, sunElevation / 0.35)
      : sunElevation >= -0.3 ? mixPalettes(NIGHT_PALETTE, DAWN_PALETTE, (sunElevation + 0.3) / 0.3)
        : NIGHT_PALETTE;
  const nightAmount = clamp(-sunElevation / 0.3, 0, 1);
  return { sunElevation, sunProgress, moonElevation, moonProgress, palette, nightAmount };
}

/**
 * A mountain range: triangular peaks with notched edges, merging into each other. It's measured in
 * sky heights (not screen widths), so on a narrow screen the hills have the same shape and fewer of
 * them show; `extension` is the drawing's width in that unit.
 */
function createRange(random: () => number, extension: number, peaksPerUnit: number, minElevation: number, maxElevation: number, minWidth: number, maxWidth: number) {
  const peakCount = Math.max(3, Math.round((extension + 0.3) * peaksPerUnit));
  const peaks = Array.from({ length: peakCount }, (_, i) => ({
    center: -0.15 + ((extension + 0.3) * (i + random() * 0.8)) / peakCount,
    elevation: minElevation + random() * (maxElevation - minElevation),
    width: minWidth + random() * (maxWidth - minWidth),
  }));
  const phaseShift = random() * 100;
  /**
   * The range's height at `distance` from the left edge (in sky heights), in fractions of the sky's
   * height. Without `withNotch`, the hills' general shape (to know which way each slope faces
   * without the edge's notches flipping it every so often).
   */
  return (distance: number, withNotch = true) => {
    let elevation = 0;
    for (const peak of peaks) elevation = Math.max(elevation, peak.elevation * (1 - Math.abs(distance - peak.center) / peak.width));
    if (!withNotch) return elevation;
    return elevation + 0.004 * Math.sin(distance * 90 + phaseShift) + 0.0025 * Math.sin(distance * 210 + phaseShift * 2);
  };
}

/** Clouds: each with its height, size and speed; the far ones are smaller, slower and hazier. */
const CLOUDS = [
  { start: 0.08, elevation: 0.16, size: 1.15, speed: 9, farness: 0.1 },
  { start: 0.62, elevation: 0.1, size: 0.9, speed: 7, farness: 0.2 },
  { start: 0.36, elevation: 0.3, size: 0.6, speed: 4.5, farness: 0.45 },
  { start: 0.86, elevation: 0.38, size: 0.45, speed: 3.5, farness: 0.55 },
  { start: 0.22, elevation: 0.46, size: 0.36, speed: 2.5, farness: 0.65 },
];

/**
 * Low clouds on the mountains: long wisps that stay stuck to the hills and drift very slowly.
 * `elevation` is their center (in sky heights, from the top), `size` in sky heights; those with
 * `betweenRanges` stay behind the near range.
 */
const RANGE_CLOUDS = [
  { start: 0.12, elevation: 0.55, size: 0.06, speed: 0.9, betweenRanges: true },
  { start: 0.47, elevation: 0.585, size: 0.045, speed: 0.7, betweenRanges: false },
  { start: 0.72, elevation: 0.545, size: 0.065, speed: 1.1, betweenRanges: true },
  { start: 0.95, elevation: 0.59, size: 0.04, speed: 0.6, betweenRanges: false },
];

/**
 * The mantis: it crosses only once, from left to right, `appears` seconds after arriving, and takes
 * `duration` seconds. It walks in jerks (moving and stopping, `steps` times), like real ones. Its
 * size is given by `mantisSize`.
 */
const MANTIS = { appears: 4, duration: 24, steps: 9 };

/**
 * The mound: center, half width and height in pixels for a `width` × `height` sky (the hole's and
 * title's CSS uses the same measures). On big screens it grows with the website's scale
 * (`--scale`), like the tunnel coming down from it.
 */
const moundSize = (width: number, height: number) => {
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1;
  return {
    center: width / 2, halfWidth: Math.min(170 * scale, width * 0.24), height: Math.min(84 * scale, height * 0.11),
    // The anthill's mouth: as wide as the tunnel continuing underground (`--hole-width`, 84 px).
    mouthHalfWidth: 42 * scale,
  };
};

/**
 * The mantis's size (its unit: from the tip of the abdomen to the front legs it measures a bit
 * more) for a sky of `height`: big, because we see it from the ground, but with its head and
 * antennae below the title and the enter button (`.outside-entrance` in `Outside.astro`: 16 px
 * above the mound, and the 64 px button with 14 of gap, which grow with `--scale`), so the text
 * doesn't cover it when it passes through the middle.
 */
const mantisSize = (height: number, moundHeight: number) => {
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1;
  const underTitle = moundHeight + 10 + 78 * scale;
  // The antennae reach 0.78 of its size above the ground.
  return Math.min(height * 0.42, underTitle / 0.78);
};

/** What the drawing knows about a sky of a given size: what's at each place that doesn't move. */
function createOutsideMap(width: number, height: number) {
  const random = createRandom(1907);
  // Through the lens more landscape is seen than the screen's width: the map extends to the sides
  // as far as what falls in the top corners.
  const margin = Math.ceil(toLens(0, 0, width, height)[0] * -1) + 4;
  const extension = (width + 2 * margin) / height;
  // Very far away: low hills (they're far) and wide, next to the horizon.
  const far = createRange(random, extension, 9, 0.05, 0.13, 0.08, 0.17);
  const near = createRange(random, extension, 7, 0.02, 0.065, 0.07, 0.14);
  const columns = Math.ceil(width) + 2 * margin + 2;
  const farRidge = new Float32Array(columns), nearRidge = new Float32Array(columns);
  const farSlope = new Float32Array(columns), nearSlope = new Float32Array(columns);
  const meadowLine = new Float32Array(columns);
  const NEAR_RANGE_BASE = HORIZON + 0.022;
  for (let x = 0; x < columns; x++) {
    const u = (x - margin) / width, distance = x / height, step = 0.005;
    farRidge[x] = HORIZON - far(distance);
    nearRidge[x] = NEAR_RANGE_BASE - near(distance);
    farSlope[x] = far(distance + step, false) - far(distance - step, false);
    nearSlope[x] = near(distance + step, false) - near(distance - step, false);
    meadowLine[x] = NEAR_RANGE_BASE + 0.006 + 0.004 * Math.sin(u * 7 + 0.5);
  }
  const mound = moundSize(width, height);

  /**
   * What's at landscape (x, y) (which may fall outside the screen, see `toLens`) and the data its
   * color needs: slope (which way the hillside faces), whether it's snow, and how near it is (on
   * the meadow, from 0 at the horizon to 1 at the foot; on the range, from 0 at the ridge to 1 at
   * the base, for the valleys' haze).
   */
  const whatIsIn = (x: number, y: number): { layer: number; slope: number; snow: number; nearness: number } => {
    const column = clamp(Math.round(x + margin), 0, columns - 1);
    const v = y / height, u = x / width;
    const heightAboveGround = height - y;
    const distanceToCenter = Math.abs(x - mound.center);
    if (distanceToCenter < mound.halfWidth
      && heightAboveGround < mound.height * Math.pow(1 - (distanceToCenter / mound.halfWidth) ** 2, 0.9)) {
      return { layer: LAYER.mound, slope: 0, snow: 0, nearness: 1 };
    }
    if (v > meadowLine[column]) return { layer: LAYER.meadow, slope: 0, snow: 0, nearness: (v - meadowLine[column]) / (1 - meadowLine[column]) };
    if (v > nearRidge[column]) {
      const snow = v < NEAR_RANGE_BASE - 0.05 + 0.006 * Math.sin(u * 90 + 1) ? 1 : 0;
      const depth = (v - nearRidge[column]) / Math.max(0.001, NEAR_RANGE_BASE - nearRidge[column]);
      return { layer: LAYER.nearRange, slope: Math.sign(nearSlope[column]), snow, nearness: depth };
    }
    if (v > farRidge[column]) {
      const snow = v < HORIZON - 0.085 + 0.008 * Math.sin(u * 70) + 0.005 * Math.sin(u * 170) ? 1 : 0;
      const depth = (v - farRidge[column]) / Math.max(0.001, HORIZON - farRidge[column]);
      return { layer: LAYER.farRange, slope: Math.sign(farSlope[column]), snow, nearness: depth };
    }
    return { layer: LAYER.sky, slope: 0, snow: 0, nearness: 0 };
  };
  return { whatIsIn, mound };
}

/**
 * The vertex shader: each dot's color at this moment (what's described at the top of the file) and
 * its size, the same for all. Colors go from 0 to 1.
 */
const DOTS_SHADER = `
precision highp float;
#define WIDE_ANGLE ${WIDE_ANGLE.toFixed(3)}
#define DISC_DISTORTION ${DISC_DISTORTION.toFixed(3)}
attribute vec2 aPosition;
attribute float aLayer;
attribute vec4 aData; // random, slope, snow, nearness
uniform vec2 uSize;
uniform mediump float uDiameter;
uniform float uSeconds;
uniform vec3 uSky;
uniform vec3 uHorizon;
uniform vec3 uLight;
uniform float uAmbient;
uniform vec2 uSun;
uniform float uSunRadius;
uniform vec3 uSunColor;
uniform float uSunElevation;
uniform float uLowSun;
uniform vec2 uLightSource; // where what lights is: the sun by day, the moon at night
uniform vec3 uSourceColor; // the color of its direct light
uniform float uLightStrength; // how much it lights from the side (0 without sun or moon, 1 in full sun)
uniform vec2 uMoon;
uniform vec3 uSunOnScreen; // where the sun shows on screen and how much it shrinks there (\`fromLens\`)
uniform vec3 uMoonOnScreen; // the same for the moon
uniform float uMoonElevation;
uniform float uNight;
uniform vec4 uClouds[5];
uniform vec3 uMound; // center, half width, height
uniform float uMouthHalfWidth; // the anthill's mouth, in the mound
uniform vec4 uRangeClouds[4]; // x, y, size, 1 if it's behind the near range
uniform vec4 uMantis; // middle x, ground y, size, direction (-1 or 1; 0 if it isn't there)
uniform float uMantisStep; // which part of the step its legs are at, in radians
varying vec3 vColor;

vec3 light(vec3 color, float intensity) { return color * uLight * uAmbient * intensity; }
// Which side the light is on, seen from \`p\`: -1 to the left, 1 to the right and 0 right below.
float lightSide(vec2 p) { return clamp((uLightSource.x - p.x) / (uSize.y * 0.4), -1.0, 1.0); }
// How much something facing \`side\` (-1 left, 1 right) faces the light: 0 facing away, 1 facing it.
float facingLight(float side, vec2 p) { return clamp(side * lightSide(p) * 0.5 + 0.5, 0.0, 1.0); }
// A color with the usual light (\`light\`) plus the direct light of the sun or the moon: what faces
// it lightens and takes the source's tone, and what faces away stays in shadow.
vec3 lightFrom(vec3 color, float intensity, float facing) {
  vec3 base = light(color, intensity) * (1.0 - 0.28 * uLightStrength);
  return base + color * uSourceColor * uLightStrength * intensity * (0.7 * facing - 0.05);
}
// The trail of light under the sun or the moon: a band that shines on the meadow and the grass
// tips, stronger far away (like the sun's glint on the grass, or moonlight on the field).
vec3 lightTrail(vec2 p, float farness) {
  float band = exp(-pow((p.x - uLightSource.x) / (uSize.y * (0.22 + 0.25 * farness)), 2.0));
  // It shows more at night: on the dark field, the moon's silvery trail is what shines the most.
  return uSourceColor * uLightStrength * band * (0.1 + 0.32 * farness) * (1.0 + 0.9 * uNight);
}
float hashOf(float value) { return fract(sin(value * 127.1) * 43758.5453); }
float hashOf2(vec2 value) { return fract(sin(dot(value, vec2(127.1, 311.7))) * 43758.5453); }
// Soft (value) noise: spots from 0 to 1 that change gradually.
float noise(vec2 p) {
  vec2 cell = floor(p), inside = fract(p);
  vec2 curve = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(hashOf2(cell), hashOf2(cell + vec2(1.0, 0.0)), curve.x),
             mix(hashOf2(cell + vec2(0.0, 1.0)), hashOf2(cell + vec2(1.0, 1.0)), curve.x), curve.y);
}
// Three layers of noise, from big spots to small ones.
float layeredNoise(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1 + 7.3) + 0.15 * noise(p * 4.3 + 1.7); }
// From yellowish green to bluish green, so the grass isn't a single green.
vec3 variedGreen(vec3 green, float hue) { return mix(green * vec3(1.12, 1.04, 0.72), green * vec3(0.82, 1.0, 1.12), hue); }

vec3 skyAt(vec2 p) {
  vec3 color = mix(uSky, uHorizon, pow(clamp(p.y / uSize.y / ${HORIZON.toFixed(2)}, 0.0, 1.0), 1.5));
  // A barely visible veil, so the sky isn't a plain gradient.
  color *= 0.97 + 0.06 * layeredNoise(p / vec2(320.0, 110.0) + vec2(uSeconds * 0.01, 0.0));
  if (uSunElevation > -0.25) {
    float dist = length(p - uSun) / (uSize.y * (0.4 + 0.2 * uLowSun));
    float heightValue = clamp((uSunElevation + 0.25) / 0.3, 0.0, 1.0);
    float glow = exp(-dist * dist) * (0.42 + 0.4 * uLowSun) * heightValue;
    color = mix(color, mix(vec3(1.0, 0.98, 0.9), uSunColor, 0.4 + 0.5 * uLowSun), glow);
    // And a wider glow that lightens the whole sky on that side.
    color += vec3(0.1, 0.09, 0.06) * exp(-dist * 0.9) * heightValue;
  }
  // The moon also lights: a whitish halo, much smaller and fainter than the sun's.
  if (uMoonElevation > -0.2) {
    float dist = length(p - uMoon) / (uSize.y * 0.16);
    float halo = exp(-dist * dist) * 0.32 * clamp((uMoonElevation + 0.2) / 0.3, 0.0, 1.0);
    color = mix(color, vec3(0.86, 0.89, 0.96), halo);
  }
  return color;
}

// From the center of the sun's or moon's disc to this point, in landscape pixels, but measured
// almost on the screen: that way the lens hardly stretches the disc (\`DISC_DISTORTION\`).
vec2 fromDisc(vec3 onScreen, vec2 centerInLandscape, vec2 p) {
  return mix((aPosition - onScreen.xy) * onScreen.z, p - centerInLandscape, DISC_DISTORTION);
}

// The anthill's mouth, at the foot of the mound: an arch (half an ellipse over the ground) as wide
// as the tunnel continuing underground. Returns how far from its center \`p\` is: less than 1 is inside.
float inMouth(vec2 p) {
  return length(vec2((p.x - uMound.x) / uMouthHalfWidth, (uSize.y - p.y) / (uMound.z * 0.82)));
}

// Tiny ants coming and going at the foot of the mound: some go into the mouth and others come out.
// Each one is an elongated body with the head in front, and it walks with a slight sway.
bool hasAnAnt(vec2 p) {
  if (uSize.y - p.y > 22.0) return false;
  for (int i = 0; i < 6; i++) {
    float count = float(i);
    float side = mod(count, 2.0) < 0.5 ? -1.0 : 1.0;
    float progress = fract(uSeconds / (6.0 + count * 0.7) + count * 0.29);
    // The first ones go in (from outside to the mouth); the others come out.
    bool entering = count < 2.5;
    if (!entering) progress = 1.0 - progress;
    float from = uMound.y * 1.2, to = uMouthHalfWidth * 0.85;
    float x = uMound.x + side * mix(from, to, progress);
    float towards = (entering ? -side : side);
    vec2 body = vec2(x, uSize.y - 9.0 - 1.5 * sin(uSeconds * 9.0 + count * 2.0));
    vec2 d = p - body;
    if (dot(d / vec2(9.0, 5.0), d / vec2(9.0, 5.0)) <= 1.0) return true;
    vec2 head = d - vec2(towards * 12.0, -1.0);
    if (dot(head / vec2(4.5, 4.2), head / vec2(4.5, 4.2)) <= 1.0) return true;
  }
  return false;
}

bool inEllipse(vec2 p, vec2 center, vec2 radius) { vec2 d = (p - center) / radius; return dot(d, d) <= 1.0; }
// A cloud: a wide base and bumps on top, with a flat bottom.
bool inCloud(vec2 p, vec4 cloud) {
  vec2 c = cloud.xy; float s = cloud.z;
  if (p.y > c.y + 0.3 * s) return false;
  return inEllipse(p, c + vec2(0.0, 0.05) * s, vec2(1.75, 0.38) * s)
    || inEllipse(p, c + vec2(-1.0, -0.08) * s, vec2(0.5, 0.42) * s)
    || inEllipse(p, c + vec2(-0.45, -0.32) * s, vec2(0.62, 0.6) * s)
    || inEllipse(p, c + vec2(0.25, -0.42) * s, vec2(0.85, 0.62) * s)
    || inEllipse(p, c + vec2(0.95, -0.22) * s, vec2(0.6, 0.56) * s)
    || inEllipse(p, c + vec2(1.45, 0.0) * s, vec2(0.42, 0.34) * s);
}

// A low cloud on the mountains: a long, flat wisp, with its edge frayed by the noise.
// Returns how much it covers (0 outside, up to 1 in the center) so a bit of what's behind shows
// at its edges.
float inRangeCloud(vec2 p, vec4 cloud) {
  vec2 d = (p - cloud.xy) / cloud.z;
  if (abs(d.x) > 5.0 || abs(d.y) > 1.2) return 0.0;
  float shapeValue = max(1.0 - length(d / vec2(4.2, 0.55)), 0.0);
  shapeValue = max(shapeValue, 1.0 - length((d - vec2(-1.6, -0.25)) / vec2(1.7, 0.6)));
  shapeValue = max(shapeValue, 1.0 - length((d - vec2(1.3, -0.2)) / vec2(2.0, 0.55)));
  float frayed = layeredNoise(d * vec2(0.9, 2.2) + cloud.x * 0.01 + uSeconds * 0.02);
  return smoothstep(0.0, 0.35, shapeValue - 0.28 * (frayed - 0.4));
}

float distanceToSegment(vec2 p, vec2 from, vec2 to) {
  vec2 segment = to - from;
  return length(p - from - segment * clamp(dot(p - from, segment) / dot(segment, segment), 0.0, 1.0));
}
// Whether \`p\` is in an ellipse tilted \`angle\` radians (positive, the front tip goes up).
bool inTiltedEllipse(vec2 p, vec2 center, vec2 radius, float angle) {
  vec2 d = p - center;
  vec2 rotated = vec2(d.x * cos(angle) + d.y * sin(angle), -d.x * sin(angle) + d.y * cos(angle));
  return dot(rotated / radius, rotated / radius) <= 1.0;
}

// A mantis leg: from the hip to the knee (up) and from there to the foot, on the ground or raised
// while moving it forward. \`phase\` is that leg's step phase.
bool inLeg(vec2 m, vec2 hip, float kneeX, float footX, float phase, float thickness) {
  float sway = cos(phase);
  vec2 foot = vec2(footX + 0.06 * sway, 0.035 * max(0.0, -sin(phase)));
  vec2 knee = vec2(kneeX + 0.03 * sway, 0.43);
  return distanceToSegment(m, hip, knee) < thickness || distanceToSegment(m, knee, foot) < thickness * 0.85;
}

// The praying mantis in profile, facing where it walks: the long abdomen with the folded wings on
// top, the long thorax rising to the triangular head with its big eye and the antennae, the front
// legs folded as if praying and four walking legs (those of the other side, darker). \`widening\`
// makes everything a bit bigger, to draw a dark edge around it.
// Returns 0 if it isn't there; 1 the body, 2 the wings, 3 the eye, 4 its pupil, 5 a leg on this
// side and 6 one on the other.
float inMantis(vec2 p, float widening) {
  if (uMantis.w == 0.0) return 0.0;
  // In mantis units: forward and up from the ground.
  vec2 m = vec2((p.x - uMantis.x) * uMantis.w, uMantis.y - p.y) / uMantis.z;
  if (m.x < -0.8 || m.x > 0.65 || m.y < -0.05 || m.y > 0.85) return 0.0;
  // Nothing thinner than a few pixels: with dots, a thinner line would break up.
  float thin = 4.5 / uMantis.z;
  float edgeValue = widening / uMantis.z;
  // The body sways back and forth, like a leaf in the wind (mantises do it while walking).
  vec2 c = m - vec2(0.012 * sin(uSeconds * 2.7), 0.006 * sin(uMantisStep * 2.0));
  vec2 head = vec2(0.31, 0.64);
  float stepIndex = uMantisStep;

  if (edgeValue == 0.0) {
    vec2 eye = (c - head - vec2(0.018, 0.012)) / vec2(0.03, 0.032);
    if (length(eye) < 0.4) return 4.0;
    if (length(eye) < 1.0) return 3.0;
  }
  // The head: triangular, wide at the top (where the eyes go) and with the mouth pointing down.
  if (length((c - head) / vec2(0.06 + edgeValue, 0.045 + edgeValue)) < 1.0) return 1.0;
  if (distanceToSegment(c, head, head + vec2(0.015, -0.07)) < max(0.022, thin) + edgeValue) return 1.0;
  // The antennae, thin and long, forward.
  if (distanceToSegment(c, head + vec2(0.02, 0.035), head + vec2(0.17, 0.15)) < thin * 0.8 + edgeValue) return 1.0;
  if (distanceToSegment(c, head + vec2(0.17, 0.15), head + vec2(0.3, 0.14)) < thin * 0.8 + edgeValue) return 1.0;
  // The thorax: long and narrow, rising from the abdomen to the head.
  if (distanceToSegment(c, vec2(0.02, 0.34), head - vec2(0.02, 0.03)) < 0.03 + edgeValue) return 1.0;
  // The front legs, folded: the coxa goes down, the thick femur goes up and the tibia comes back folded.
  vec2 shoulder = vec2(0.22, 0.53), elbow = vec2(0.27, 0.39), wrist = vec2(0.41, 0.5), claw = vec2(0.33, 0.41);
  if (distanceToSegment(c, shoulder, elbow) < 0.024 + edgeValue || distanceToSegment(c, elbow, wrist) < 0.028 + edgeValue) return 5.0;
  if (distanceToSegment(c, wrist, claw) < max(0.016, thin) + edgeValue) return 5.0;
  // The wings folded over the abdomen, a lighter green.
  if (inTiltedEllipse(c, vec2(-0.27, 0.345), vec2(0.36 + edgeValue, 0.05 + edgeValue), 0.1)) return 2.0;
  // The abdomen, long, with the back tip slightly raised.
  if (inTiltedEllipse(c, vec2(-0.28, 0.3), vec2(0.34 + edgeValue, 0.075 + edgeValue), 0.1)) return 1.0;
  // The walking legs, in alternating pairs (the middle one with the back one of the other side).
  float thickness = max(0.013, thin) + edgeValue;
  if (inLeg(c, vec2(0.04, 0.33), 0.15, 0.22, stepIndex, thickness)) return 5.0;
  if (inLeg(c, vec2(-0.03, 0.31), -0.2, -0.36, stepIndex + 3.14159, thickness)) return 5.0;
  if (inLeg(c, vec2(0.06, 0.33), 0.18, 0.27, stepIndex + 3.14159, thickness)) return 6.0;
  if (inLeg(c, vec2(-0.01, 0.31), -0.15, -0.3, stepIndex, thickness)) return 6.0;
  return 0.0;
}

// The color of each part of the mantis: lime green, to stand out against the meadow's green,
// lighter on top; the yellowish eye with its pupil; the legs on the other side, in shadow.
vec3 mantisColor(float part, float hash1) {
  vec3 green = part > 5.5 ? vec3(0.24, 0.42, 0.12)
    : part > 4.5 ? vec3(0.5, 0.74, 0.2)
    : part > 3.5 ? vec3(0.12, 0.16, 0.06)
    : part > 2.5 ? vec3(0.86, 0.88, 0.5)
    : part > 1.5 ? vec3(0.7, 0.88, 0.34)
    : vec3(0.56, 0.82, 0.22);
  return light(green, 1.12 + 0.12 * hash1);
}

// Grass blades standing on the ground, one every \`gap\` pixels (shifted a bit at random), of
// different heights, widths and tilts, which the wind sways more the higher up. The front ones are
// lower in front of the mound. Returns (relative height in the blade, tone, which side of the blade
// the point is on from -1 to 1, 1 if there's a blade).
vec4 bladeAt(vec2 p, float gap, float minHeight, float maxHeight, float baseWidth, float seed, float dipsBeforeMound) {
  float heightAboveGround = uSize.y - p.y;
  if (heightAboveGround > maxHeight * 1.05) return vec4(0.0);
  float column = floor(p.x / gap);
  for (int i = -7; i <= 7; i++) {
    float c = column + float(i);
    float base = (c + 0.5 + (hashOf(c * 1.31 + seed + 9.1) - 0.5) * 0.9) * gap;
    float elevation = mix(minHeight, maxHeight, pow(hashOf(c + seed), 1.6));
    float distanceToMound = abs(base - uMound.x) / uMound.y;
    elevation *= mix(1.0, mix(0.06, 1.0, smoothstep(0.7, 2.0, distanceToMound)), dipsBeforeMound);
    if (heightAboveGround > elevation) continue;
    float t = heightAboveGround / elevation;
    float tilt = (hashOf(c * 1.7 + seed) - 0.5) * 0.55 * elevation;
    float wind = (sin(uSeconds * 1.3 - base * 0.006) + 0.4 * sin(uSeconds * 2.3 - base * 0.017 + c)) * 0.09 * elevation;
    float x = base + (tilt + wind) * t * t;
    float halfWidth = 0.5 * baseWidth * (0.6 + 0.8 * hashOf(c * 3.3 + seed)) * (1.0 - 0.88 * t);
    float side = (p.x - x) / halfWidth;
    if (abs(side) < 1.0) return vec4(t, hashOf(c * 5.7 + seed), side, 1.0);
  }
  return vec4(0.0);
}

// A blade's color: dark at the base and light at the tip, in its tone's green, with the side facing
// the light more lit and the tip shining in the trail of light; the back ones, darker and duller.
vec3 bladeColor(vec4 blade, bool isInFront, vec2 p) {
  float t = blade.x;
  vec3 green = t < 0.45 ? mix(vec3(26.0, 66.0, 22.0), vec3(78.0, 150.0, 46.0), t / 0.45)
                        : mix(vec3(78.0, 150.0, 46.0), vec3(186.0, 220.0, 100.0), (t - 0.45) / 0.55);
  green = variedGreen(green / 255.0, blade.y);
  // The side facing the light, much lighter; the central vein, a bit lighter.
  float lightValue = 0.95 + 0.08 * (1.0 - abs(blade.z));
  vec3 color = lightFrom(green, lightValue, facingLight(blade.z, p));
  color += lightTrail(p, 0.3) * smoothstep(0.4, 1.0, t);
  return isInFront ? color : mix(color * 0.85, uHorizon * uAmbient, 0.18);
}

void main() {
  // The landscape place seen at this point through the lens (like \`toLens\`).
  vec2 fromCenter = aPosition - vec2(uSize.x * 0.5, uSize.y);
  vec2 p = vec2(uSize.x * 0.5, uSize.y) + fromCenter * (1.0 + WIDE_ANGLE * dot(fromCenter, fromCenter) / (uSize.y * uSize.y));
  float hash1 = aData.x, slope = aData.y, snow = aData.z, nearness = aData.w;
  // How much a mountain slope faces the light (\`slope\`: which way it rises).
  float facingSlope = clamp(0.5 - slope * lightSide(p), 0.0, 1.0);
  vec3 color;

  vec4 frontGrass = bladeAt(p, 18.0, uSize.y * 0.1, uSize.y * 0.38, 30.0, 3.0, 1.0);
  // Which part of the mantis is at the point (7 if it's its dark edge, 0 if it isn't there).
  float mantis = inMantis(p, 0.0);
  if (mantis < 0.5 && inMantis(p, 4.0) > 0.5) mantis = 7.0;
  // One in three front blades stays in front of it and the others behind: it passes through
  // the grass, and one can still see what it is.
  bool grassCoversIt = frontGrass.w > 0.5 && (mantis < 0.5 || frontGrass.y > 0.66);
  // No grass grows in front of the anthill's mouth: that way it shows whole and continues in the tunnel below.
  if (aLayer > 4.5 && inMouth(p) < 1.2) frontGrass.w = 0.0;
  if (mantis > 0.5 && !grassCoversIt) frontGrass.w = 0.0;
  if (frontGrass.w > 0.5) {
    color = bladeColor(frontGrass, true, p);
  } else if (aLayer > 4.5) {
    // The mound: lighter on the light's side and at the top, with grains.
    float side = (p.x - uMound.x) / uMound.y;
    float above = clamp((uSize.y - p.y) / uMound.z, 0.0, 1.0);
    float lightValue = 0.92 + 0.12 * above;
    vec3 soil = mix(vec3(118.0, 84.0, 58.0), vec3(176.0, 130.0, 90.0), layeredNoise(p / 9.0));
    if (hash1 < 0.12) soil *= 0.7;
    if (hash1 > 0.9) soil *= 1.2;
    color = lightFrom(soil / 255.0, lightValue, facingLight(clamp(side, -1.0, 1.0), p));
    // The anthill's mouth: inside, dark towards the back, but next to the edge (higher, on the ceiling)
    // the soil wall in shadow can be seen, and somewhat lighter the one facing the incoming
    // light. Outside, the raised edge of dug-up soil, light on top, with a line of shadow right
    // where the hole starts.
    float mouth = inMouth(p);
    float heightInMouth = clamp((uSize.y - p.y) / (uMound.z * 0.82), 0.0, 1.0);
    if (mouth < 1.0) {
      float wall = smoothstep(0.78, 1.0, mouth) * smoothstep(0.2, 0.7, heightInMouth);
      float incomingLight = facingLight(-sign(p.x - uMound.x), p);
      vec3 shadedWall = light(soil / 255.0, 0.3 + 0.2 * incomingLight);
      color = mix(vec3(0.02, 0.017, 0.015), shadedWall, wall);
    } else if (mouth < 1.55) {
      // The edge: freshly dug soil, lighter and orange, raised around the mouth.
      vec3 dugUp = mix(vec3(196.0, 142.0, 92.0), vec3(226.0, 176.0, 118.0), layeredNoise(p / 6.0)) / 255.0;
      float amount = smoothstep(1.55, 1.2, mouth) * smoothstep(0.0, 0.25, heightInMouth);
      color = mix(color, lightFrom(dugUp, 1.05 + 0.1 * hash1, facingLight(sign(p.x - uMound.x), p)), amount);
    }
  } else if (mantis > 0.5) {
    // The mantis, behind the front grass and the mound but in front of everything else, with a dark
    // edge so it stands out from the meadow.
    color = mantis > 6.5 ? light(vec3(0.1, 0.18, 0.06), 1.0) : mantisColor(mantis, hash1);
  } else {
    vec4 backGrass = bladeAt(p, 8.0, 18.0, uSize.y * 0.13, 11.0, 11.0, 0.4);
    if (backGrass.w > 0.5 && aLayer > 2.5) {
      color = bladeColor(backGrass, false, p);
    } else if (aLayer > 2.5) {
      // The meadow: hazy and light far away, deep green near, with spots of light and shadows of
      // passing clouds.
      vec2 place = vec2(p.x / mix(60.0, 140.0, nearness), nearness * mix(14.0, 5.0, nearness));
      float spots = layeredNoise(place);
      vec3 grass = mix(vec3(150.0, 184.0, 116.0), vec3(104.0, 148.0, 64.0), pow(nearness, 0.8)) / 255.0;
      grass = variedGreen(grass, noise(place * 0.6 + 4.0)) * (0.8 + 0.4 * spots);
      float cloudShadow = smoothstep(0.55, 0.72, layeredNoise(vec2(p.x / 260.0 - uSeconds * 0.035, nearness * 2.5 + 3.0)));
      color = lightFrom(grass, 1.0 - 0.32 * cloudShadow, 0.6);
      color += lightTrail(p, 1.0 - nearness) * (0.7 + 0.6 * spots) * (1.0 - 0.6 * cloudShadow);
      color = mix(color, uHorizon * uAmbient, 0.45 * pow(1.0 - nearness, 3.0));
    } else if (aLayer > 0.5) {
      // The mountains, far away: textured rock, the slope facing the sun lighter, bluish snow in the
      // shadow, and haze (more on the far range and in the valleys).
      bool isNear = aLayer > 1.5;
      float surface = layeredNoise(p / vec2(18.0, 12.0));
      vec3 rock = (isNear ? vec3(78.0, 92.0, 104.0) : vec3(104.0, 120.0, 150.0)) / 255.0 * (0.82 + 0.36 * surface);
      vec3 shadedSnow = vec3(0.66, 0.74, 0.88), sunlitSnow = vec3(1.0, 0.98, 0.95);
      vec3 material = snow > 0.5 ? mix(shadedSnow, sunlitSnow, facingSlope) * (0.94 + 0.08 * surface) : rock;
      color = lightFrom(material, mix(0.8, 1.0, facingSlope), facingSlope);
      // At night the haze looks dark: with the moon, it lightens so the lit snow shows.
      float haze = ((isNear ? 0.34 : 0.55) + 0.25 * nearness) * (1.0 - 0.4 * uNight * uLightStrength);
      color = mix(color, uHorizon * mix(1.0, uAmbient, 0.5), clamp(haze, 0.0, 0.9));
    } else {
      // The sky: whatever passes in front (a cloud, the sun, the moon) changes the dot's color.
      vec3 skyColor = skyAt(p);
      color = skyColor;
      bool hasCloud = false;
      for (int i = 0; i < 5; i++) {
        if (!hasCloud && inCloud(p, uClouds[i])) {
          hasCloud = true;
          vec4 cloud = uClouds[i];
          // Light on top and grey below, with lighter and darker bumps, and lighter on the light's
          // side; the far ones fade into the sky.
          float above = clamp((cloud.y - p.y) / cloud.z + 0.5, 0.0, 1.0);
          float bumps = layeredNoise((p - cloud.xy) / (cloud.z * 0.35));
          float lightValue = 0.72 + 0.22 * above + 0.16 * bumps;
          vec3 white = mix(vec3(0.86, 0.88, 0.94), vec3(1.0, 0.99, 0.96), above);
          float facing = facingLight(clamp((p.x - cloud.x) / (cloud.z * 1.6), -1.0, 1.0), cloud.xy);
          color = mix(lightFrom(white, lightValue, facing), skyColor, cloud.w * 0.6);
        }
      }
      if (!hasCloud) {
        vec2 towardsSun = fromDisc(uSunOnScreen, uSun, p);
        float toSunEdge = length(towardsSun) / uSunRadius;
        if (uSunElevation > -0.2 && toSunEdge < 1.0) {
          // The disc: almost white and dazzling in the center, warm yellow outwards and darker and
          // more orange at the edge (like the real sun), with a barely visible granulation that
          // slowly boils. When rising and setting, everything more orange.
          vec3 center = mix(vec3(1.0, 1.0, 0.96), vec3(1.0, 0.9, 0.68), uLowSun);
          vec3 edgeValue = uSunColor * vec3(1.0, 0.9, 0.76);
          color = mix(center, mix(uSunColor, vec3(1.0), 0.2), smoothstep(0.2, 0.65, toSunEdge));
          color = mix(color, edgeValue, smoothstep(0.8, 1.0, toSunEdge));
          color *= 0.98 + 0.05 * noise(towardsSun / 5.0 + uSeconds * 0.6);
        } else if (uSunElevation > -0.2 && toSunEdge < 3.4) {
          // The corona: a warm glow next to the disc that fades fast, with soft rotating rays.
          float angle = atan(towardsSun.y, towardsSun.x);
          float rays = 0.75 + 0.25 * sin(angle * 9.0 + uSeconds * 0.15) * sin(angle * 5.0 - uSeconds * 0.1);
          float corona = exp(-(toSunEdge - 1.0) * 1.8) * 0.85 * rays * clamp((uSunElevation + 0.2) / 0.25, 0.0, 1.0);
          color = mix(color, mix(vec3(1.0, 0.95, 0.8), uSunColor, 0.55), clamp(corona, 0.0, 1.0));
        }
        // Where the sun's disc is, the moon and the stars don't show.
        bool inSunDisc = uSunElevation > -0.2 && toSunEdge < 1.0;
        if (inSunDisc) {
          // (already painted above)
        } else if (uMoonElevation > -0.2 && length(fromDisc(uMoonOnScreen, uMoon, p)) < uSunRadius * 0.75) {
          float craters = layeredNoise(fromDisc(uMoonOnScreen, uMoon, p) / 9.0);
          color = mix(vec3(0.95, 0.95, 0.98), vec3(0.7, 0.72, 0.8), smoothstep(0.45, 0.7, craters));
        } else if (uNight > 0.0 && hash1 < 0.015 && p.y / uSize.y < 0.58) {
          float brightness = uNight * (0.55 + 0.45 * sin(uSeconds * 2.4 + hash1 * 9000.0));
          color = mix(skyColor, vec3(1.0, 1.0, 0.96), brightness);
        }
      }
    }
  }

  // The ants, at the foot of the mound (outside the mouth: inside they no longer show).
  if (frontGrass.w < 0.5 && mantis < 0.5 && hasAnAnt(p) && inMouth(p) > 1.0) {
    color = light(vec3(0.08, 0.045, 0.03), 0.9 + 0.2 * hash1);
  }

  // The low clouds on the mountains, in front of the sky and the hills (those between the
  // ranges, behind the near one), but not of the meadow or the grass. White on the sun's side,
  // grey below, with haze; at their edges a bit of what's behind shows.
  if (aLayer < 2.5 && frontGrass.w < 0.5 && mantis < 0.5) {
    for (int i = 0; i < 4; i++) {
      vec4 cloud = uRangeClouds[i];
      if (cloud.w > 0.5 && aLayer > 1.5) continue;
      float covers = inRangeCloud(p, cloud);
      if (covers > 0.0) {
        float above = clamp(0.5 - (p.y - cloud.y) / cloud.z, 0.0, 1.0);
        float sideLight = facingLight(clamp((p.x - cloud.x) / (cloud.z * 4.0), -1.0, 1.0), cloud.xy);
        float bumps = layeredNoise((p - cloud.xy) / (cloud.z * 0.5));
        vec3 white = mix(vec3(0.58, 0.62, 0.7), vec3(1.0, 0.99, 0.96), clamp(above * 0.75 + sideLight * 0.25 + 0.25 * (bumps - 0.5), 0.0, 1.0));
        vec3 fromCloud = mix(light(white, 1.0 + 0.08 * hash1), uHorizon * mix(1.0, uAmbient, 0.5), cloud.w > 0.5 ? 0.18 : 0.1);
        color = mix(color, fromCloud, covers * 0.92);
      }
    }
  }

  // Each dot, barely lighter or darker than its neighbors: texture.
  // As in a wide-angle lens, the corners are a bit darker.
  vec2 toEdge = (aPosition - uSize * 0.5) / (uSize * 0.5);
  color *= 1.0 - 0.22 * smoothstep(0.55, 1.45, length(toEdge));
  vColor = color * (0.95 + 0.1 * hash1);
  gl_PointSize = uDiameter;
  gl_Position = vec4(aPosition.x / uSize.x * 2.0 - 1.0, 1.0 - aPosition.y / uSize.y * 2.0, 0.0, 1.0);
}
`;

/**
 * The fragment shader: each round dot, with a very thin edge barely darker, of the dot's same
 * color, and the rim smoothed so it doesn't look jagged.
 */
const ROUND_DOT_SHADER = `
precision mediump float;
varying vec3 vColor;
uniform mediump float uDiameter;
void main() {
  float dist = length(gl_PointCoord - 0.5) * 2.0;
  float pixelWidth = 2.0 / uDiameter;
  float opacity = 1.0 - smoothstep(1.0 - pixelWidth, 1.0, dist);
  if (opacity <= 0.0) discard;
  float edgeValue = smoothstep(1.0 - pixelWidth * 2.5, 1.0 - pixelWidth * 0.5, dist);
  vec3 color = vColor * mix(1.0, 0.85, edgeValue);
  gl_FragColor = vec4(color * opacity, opacity);
}
`;

/**
 * Builds the outside drawing on `canvas`, or returns `null` if the browser has no WebGL or can't
 * handle the shaders (then the plain CSS sky remains). `resize` builds the grid again (when the
 * window is resized) and `draw` paints moment `phase` of the cycle (from 0 to 1), with the wind
 * and the clouds at `seconds`.
 */
export function createOutsideDots(canvas: HTMLCanvasElement) {
  try {
    return buildOutsideDots(canvas);
  } catch (error) {
    // A graphics card that can't compile the shaders mustn't break the way into the nest.
    console.warn('Ant: could not draw the outside with WebGL', error);
    return null;
  }
}

function buildOutsideDots(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });
  if (!gl) return null;

  const compile = (kind: number, code: string) => {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, DOTS_SHADER));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, ROUND_DOT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const uniforms = Object.fromEntries([
    'uSize', 'uDiameter', 'uSeconds', 'uSky', 'uHorizon', 'uLight', 'uAmbient', 'uSun', 'uSunRadius',
    'uSunColor', 'uSunElevation', 'uLowSun', 'uLightSource', 'uSourceColor', 'uLightStrength', 'uMoon', 'uSunOnScreen', 'uMoonOnScreen', 'uMoonElevation', 'uNight', 'uClouds', 'uMound', 'uMouthHalfWidth',
    'uRangeClouds', 'uMantis', 'uMantisStep',
  ].map((name) => [name, gl.getUniformLocation(program, name)]));
  const buffer = gl.createBuffer();
  const attributes = { aPosition: 2, aLayer: 1, aData: 4 };
  const FLOATS_PER_DOT = 7;
  let pointCount = 0, width = 0, height = 0, currentMantisSize = 0;

  const resize = () => {
    const density = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    gl.viewport(0, 0, canvas.width, canvas.height);

    // The grid: a column centered in the middle (over the hole) and the last row next to the ground.
    const map = createOutsideMap(width, height);
    currentMantisSize = mantisSize(height, map.mound.height);
    const random = createRandom(4242);
    const columns = 2 * Math.ceil(width / 2 / GRID_STEP) + 1;
    const rows = Math.ceil(height / GRID_STEP);
    const originX = width / 2 - ((columns - 1) / 2) * GRID_STEP;
    const originY = height - GRID_STEP / 2 - (rows - 1) * GRID_STEP;
    pointCount = columns * rows;
    const data = new Float32Array(pointCount * FLOATS_PER_DOT);
    let index = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = originX + column * GRID_STEP, y = originY + row * GRID_STEP;
        const place = map.whatIsIn(...toLens(x, y, width, height));
        data[index++] = x; data[index++] = y; data[index++] = place.layer;
        data[index++] = random(); data[index++] = place.slope; data[index++] = place.snow; data[index++] = place.nearness;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let offset = 0;
    for (const [name, size] of Object.entries(attributes)) {
      const placement = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(placement);
      gl.vertexAttribPointer(placement, size, gl.FLOAT, false, FLOATS_PER_DOT * 4, offset * 4);
      offset += size;
    }
    gl.uniform2f(uniforms.uSize, width, height);
    gl.uniform1f(uniforms.uDiameter, GRID_STEP * DOT_DIAMETER * density);
    gl.uniform1f(uniforms.uSunRadius, Math.max(18, height * 0.062));
    gl.uniform3f(uniforms.uMound, map.mound.center, map.mound.halfWidth, map.mound.height);
    gl.uniform1f(uniforms.uMouthHalfWidth, map.mound.mouthHalfWidth);
  };

  const draw = (phase: number, seconds: number) => {
    if (pointCount === 0) return;
    const { sunElevation, sunProgress, moonElevation, moonProgress, palette, nightAmount } = timeOfDay(phase);
    const lowSun = 1 - clamp(sunElevation / 0.35, 0, 1);
    const inUnits = (color: Color): [number, number, number] => [color[0] / 255, color[1] / 255, color[2] / 255];
    gl.uniform1f(uniforms.uSeconds, seconds);
    gl.uniform3f(uniforms.uSky, ...inUnits(palette.sky));
    gl.uniform3f(uniforms.uHorizon, ...inUnits(palette.horizon));
    // At night, with the moon up, the light is whiter and stronger: the moon lights.
    const moonlight = nightAmount * clamp(moonElevation / 0.3, 0, 1);
    gl.uniform3f(uniforms.uLight, ...inUnits(mix(palette.light, [215, 222, 238], 0.55 * moonlight)));
    gl.uniform1f(uniforms.uAmbient, palette.ambient + 0.2 * moonlight);
    // The sun (or the moon) travels an arc: it rises and sets behind the mountains.
    const sunX = width * (0.08 + 0.84 * sunProgress);
    gl.uniform2f(uniforms.uSun, sunX, height * (HORIZON - sunElevation * 0.52));
    gl.uniform3f(uniforms.uSunColor, ...inUnits(mix(SUN_COLOR, LOW_SUN_COLOR, lowSun)));
    gl.uniform1f(uniforms.uSunElevation, sunElevation);
    gl.uniform1f(uniforms.uLowSun, lowSun);
    const moonX = width * (0.08 + 0.84 * moonProgress), moonY = height * (HORIZON - moonElevation * 0.52);
    gl.uniform2f(uniforms.uMoon, moonX, moonY);
    gl.uniform3f(uniforms.uSunOnScreen, ...fromLens(sunX, height * (HORIZON - sunElevation * 0.52), width, height));
    gl.uniform3f(uniforms.uMoonOnScreen, ...fromLens(moonX, moonY, width, height));
    // Direct light comes from the source that lights the most: the sun (fully as soon as it rises)
    // or, at night, the moon, fainter and silvery.
    const sunStrength = clamp((sunElevation + 0.04) / 0.2, 0, 1);
    const moonStrength = 0.85 * moonlight;
    const moonLights = moonStrength > sunStrength;
    gl.uniform2f(uniforms.uLightSource, moonLights ? moonX : sunX, moonLights ? moonY : height * (HORIZON - sunElevation * 0.52));
    gl.uniform3f(uniforms.uSourceColor, ...inUnits(moonLights ? MOONLIGHT : mix(SUNLIGHT, LOW_SUNLIGHT, lowSun)));
    gl.uniform1f(uniforms.uLightStrength, moonLights ? moonStrength : sunStrength);
    gl.uniform1f(uniforms.uMoonElevation, moonElevation);
    gl.uniform1f(uniforms.uNight, nightAmount);
    // Where each cloud is now (they move with the wind and come back in from the left).
    const margin = height * 0.4, track = width + 2 * margin;
    const clouds = new Float32Array(CLOUDS.length * 4);
    CLOUDS.forEach((cloud, i) => {
      const x = ((((cloud.start * track + cloud.speed * seconds * (width / 1000)) % track) + track) % track) - margin;
      clouds.set([x, cloud.elevation * height, cloud.size * height * 0.085, cloud.farness], i * 4);
    });
    gl.uniform4fv(uniforms.uClouds, clouds);
    // The mountain clouds drift very slowly and wrap around.
    const rangeClouds = new Float32Array(RANGE_CLOUDS.length * 4);
    RANGE_CLOUDS.forEach((cloud, i) => {
      const size = cloud.size * height;
      const cloudPath = width + 10 * size;
      const x = ((((cloud.start * cloudPath + cloud.speed * seconds * (width / 1000)) % cloudPath) + cloudPath) % cloudPath) - 5 * size;
      rangeClouds.set([x, cloud.elevation * height, size, cloud.betweenRanges ? 1 : 0], i * 4);
    });
    gl.uniform4fv(uniforms.uRangeClouds, rangeClouds);
    // The mantis: it crosses only once, in jerks. The progress stops completely between steps
    // (the derivative of t - sin(2πnt)/2πn is 1 - cos(2πnt), which reaches 0) and the legs only
    // move while it advances: their phase comes from the distance traveled.
    const mantisTime = (seconds - MANTIS.appears) / MANTIS.duration;
    if (mantisTime > 0 && mantisTime < 1) {
      const size = currentMantisSize;
      const stepTurn = 2 * Math.PI * MANTIS.steps;
      const progress = mantisTime - Math.sin(stepTurn * mantisTime) / stepTurn;
      const mantisPath = width + 1.6 * size;
      // Each cycle of the legs carries it a quarter of its size.
      gl.uniform4f(uniforms.uMantis, -0.7 * size + progress * mantisPath, height, size, 1);
      gl.uniform1f(uniforms.uMantisStep, (2 * Math.PI * progress * mantisPath) / (0.25 * size));
    } else {
      gl.uniform4f(uniforms.uMantis, 0, 0, 1, 0);
    }

    // No background color: between the dots it stays dark, like a screen of turned-off lights.
    gl.clearColor(COLOR_BETWEEN_DOTS[0], COLOR_BETWEEN_DOTS[1], COLOR_BETWEEN_DOTS[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, pointCount);
  };

  resize();
  return { resize, draw };
}
