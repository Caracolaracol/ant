// Generates `src/assets/soil.svg`, the soil grain used as the background of the whole website:
// grains with random place, size, shape and tone (fixed seed, so it always comes out the same), so
// the soil doesn't look like a grid of dots. It's a 640×560 tile that repeats seamlessly. Run it by
// hand only to change the texture: `node scripts/soil.mjs`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIDTH = 640;
const HEIGHT = 560;
const LIGHT_COLOR = '#ffecd2';
const DARK_COLOR = '#000';

/** Repeatable random numbers (mulberry32): the same seed always gives the same soil. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = random(2026);
const between = (a, b) => a + r() * (b - a);
/** Normal deviate (Box-Muller), to crowd the grains of a clump. */
const normal = (sigma) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) * sigma;
const dec = (n) => String(Math.round(n * 10) / 10);

// Each grain is a short stroke with a round tip. They're grouped by color, opacity and width into
// a single `<path>` per group, so the SVG stays light.
const groups = new Map();

/** Adds a grain; if it touches an edge it repeats on the other side so the tile has no seams. */
function grain(color, [opMin, opMax], [gMin, gMax], x = between(0, WIDTH), y = between(0, HEIGHT)) {
  x = ((x % WIDTH) + WIDTH) % WIDTH;
  y = ((y % HEIGHT) + HEIGHT) % HEIGHT;
  const op = Math.round(between(opMin, opMax) * 100) / 100;
  const g = Math.round(between(gMin, gMax) * 2) / 2;
  // Some grains are elongated, in any direction.
  const length = r() < 0.6 ? [0, 0] : [between(-1, 1) * g * 0.6, between(-1, 1) * g * 0.6];
  const key = `${color}|${op}|${g}`;
  if (!groups.has(key)) groups.set(key, []);
  for (const ox of [-WIDTH, 0, WIDTH]) {
    for (const oy of [-HEIGHT, 0, HEIGHT]) {
      const px = x + ox;
      const py = y + oy;
      if (px >= -g && px <= WIDTH + g && py >= -g && py <= HEIGHT + g) {
        groups.get(key).push(`M${dec(px)} ${dec(py)}l${dec(length[0])} ${dec(length[1])}`);
      }
    }
  }
}

for (let i = 0; i < 650; i++) grain(LIGHT_COLOR, [0.03, 0.09], [1, 2.5]); // light grains
for (let i = 0; i < 520; i++) grain(DARK_COLOR, [0.1, 0.3], [1, 3]); // dark grains
for (let i = 0; i < 12; i++) grain(LIGHT_COLOR, [0.03, 0.06], [3.5, 6]); // light pebbles
for (let i = 0; i < 16; i++) grain(DARK_COLOR, [0.1, 0.2], [3.5, 6.5]); // dark pebbles
// Clumps: 4 to 10 crowded grains, like packed soil.
for (let i = 0; i < 30; i++) {
  const cx = between(0, WIDTH);
  const cy = between(0, HEIGHT);
  const n = 4 + Math.floor(r() * 7);
  for (let j = 0; j < n; j++) {
    const bright = r() < 1 / 3;
    grain(bright ? LIGHT_COLOR : DARK_COLOR, bright ? [0.04, 0.08] : [0.12, 0.26], [1, 2.5], cx + normal(6), cy + normal(6));
  }
}

const strokes = [...groups]
  .map(([key, d]) => {
    const [color, op, g] = key.split('|');
    return `<path stroke="${color}" stroke-opacity="${op}" stroke-width="${g}" d="${d.join('')}"/>`;
  })
  .join('');
const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" fill="none" stroke-linecap="round">` +
  `<!-- Generado por scripts/soil.mjs; no editar a mano. -->${strokes}</svg>\n`;

const destination = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'tierra.svg');
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, svg);
console.log(`${destination}: ${svg.length} bytes`);
