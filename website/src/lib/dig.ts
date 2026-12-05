// Draws the nest's chambers and tunnel with imperfect edges, as if dug by ants.
//
// The tunnel follows the lines given by whoever builds the nest (`anthill.ts`): on the home page it
// goes from chamber to chamber, goes down at the end of each floor and has a dead-end branch; on
// narrow screens it goes straight down. Its edges wave along the line, so they look just as dug on
// a horizontal stretch, a vertical one or a curve.
//
// CSS only gives perfect curves (border-radius), so each hollow gets an SVG behind it with an
// irregular outline: a shape between a rectangle and an ellipse (superellipse) to which waves of
// different sizes and a fine jitter at each point are added, and which is then smoothed with curves.
// The shape is computed in the hollow's real pixels (it isn't stretched) and redrawn if it changes
// size. Each hollow uses its own seed, so its shape differs from the others but doesn't change when
// redrawn. Without JavaScript, the CSS rounded edges remain.

import { sampleLine, type Point } from './trail';

const NS = 'http://www.w3.org/2000/svg';
/** How much the SVG sticks out of the hollow on each side, so the waves don't clip the content. */
const MARGIN = 14;

/** Repeatable pseudo-random numbers from a seed (mulberry32). */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Joins the points with smooth curves (Catmull-Rom converted to Bézier); `closed` joins the last with the first. */
function curve(p: Point[], closed: boolean): string {
  const n = p.length;
  const en = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const [a, b, c, e] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
    const c1: Point = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6];
    const c2: Point = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return closed ? d + 'Z' : d;
}

/**
 * A closed, irregular outline for a `width`×`height` hollow (plus the margin). The big waves deform
 * the silhouette; the small ones and the per-point jitter give it the texture of soil.
 * `irregularity` (1 by default) makes them bigger: a small hollow, with waves proportional to its
 * size, would hardly look dug without it.
 */
function chamberOutline(width: number, height: number, seed: number, irregularity = 1): string {
  const r = random(seed);
  const cx = width / 2 + MARGIN, cy = height / 2 + MARGIN;
  const a = width / 2 + 4, b = height / 2 + 4;
  const exponent = 2 / (3 + r() * 1.5); // between an ellipse (2) and a rectangle (∞)
  const smaller = Math.min(width, height);
  const waves = [2, 3, 5, 7, 11, 17].map((k, i) => ({
    k,
    amp: Math.min(smaller * [0.03, 0.025, 0.018, 0.012, 0.008, 0.005][i] * irregularity, [12, 10, 7, 5, 3.5, 2.5][i]) * (0.6 + r() * 0.8),
    phase: r() * Math.PI * 2,
  }));
  const n = Math.max(48, Math.round((2 * (width + height)) / 18));
  const points: Point[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const cos = Math.cos(t), sin = Math.sin(t);
    const x = a * Math.sign(cos) * Math.abs(cos) ** exponent;
    const y = b * Math.sign(sin) * Math.abs(sin) ** exponent;
    let d = (r() - 0.5) * 3.5 * Math.sqrt(irregularity);
    for (const o of waves) d += o.amp * Math.sin(o.k * t + o.phase);
    // The wave is applied outwards/inwards according to the point's direction from the center.
    const length = Math.hypot(x, y) || 1;
    points.push([cx + x + (x / length) * d, cy + y + (y / length) * d]);
  }
  return curve(points, true);
}

/**
 * An irregular outline that follows a rectangle with rounded corners, for the documentation's
 * giant chamber: that way it stays touching the window's edges instead of narrowing at the top
 * and bottom like an ellipse. The waves are measured in pixels along the edge (not in angles), so
 * they're the same size on a short edge as on a very long one.
 */
function rectangularOutline(width: number, height: number, seed: number): string {
  const r = random(seed);
  const radius = Math.min(56, width / 4, height / 4);
  const x0 = MARGIN, y0 = MARGIN, x1 = MARGIN + width, y1 = MARGIN + height;
  // Stretches of the edge in order (clockwise): straight lines and quarter circles at the corners.
  const straightH = width - 2 * radius, straightV = height - 2 * radius, arc = (Math.PI / 2) * radius;
  const perimeter = 2 * straightH + 2 * straightV + 4 * arc;
  /** Point and outward normal at a distance `s` from the start of the edge. */
  const onEdge = (s: number): [number, number, number, number] => {
    const segments: Array<[number, (u: number) => [number, number, number, number]]> = [
      [straightH, (u) => [x0 + radius + u, y0, 0, -1]],
      [arc, (u) => { const a = -Math.PI / 2 + u / radius; return [x1 - radius + Math.cos(a) * radius, y0 + radius + Math.sin(a) * radius, Math.cos(a), Math.sin(a)]; }],
      [straightV, (u) => [x1, y0 + radius + u, 1, 0]],
      [arc, (u) => { const a = u / radius; return [x1 - radius + Math.cos(a) * radius, y1 - radius + Math.sin(a) * radius, Math.cos(a), Math.sin(a)]; }],
      [straightH, (u) => [x1 - radius - u, y1, 0, 1]],
      [arc, (u) => { const a = Math.PI / 2 + u / radius; return [x0 + radius + Math.cos(a) * radius, y1 - radius + Math.sin(a) * radius, Math.cos(a), Math.sin(a)]; }],
      [straightV, (u) => [x0, y1 - radius - u, -1, 0]],
      [arc, (u) => { const a = Math.PI + u / radius; return [x0 + radius + Math.cos(a) * radius, y0 + radius + Math.sin(a) * radius, Math.cos(a), Math.sin(a)]; }],
    ];
    for (const [length, f] of segments) {
      if (s <= length) return f(s);
      s -= length;
    }
    return segments[0][1](0);
  };
  // Wavelengths in pixels, adjusted to fit a whole number of times along the edge
  // (otherwise, there would be a jump where the outline closes).
  const waves = [[520, 9], [260, 6.5], [130, 4.5], [70, 2.8], [37, 1.6]].map(([length, amp]) => ({
    turns: Math.max(1, Math.round(perimeter / length)),
    amp: amp * (0.6 + r() * 0.8),
    phase: r() * Math.PI * 2,
  }));
  const n = Math.max(48, Math.round(perimeter / 18));
  const points: Point[] = [];
  for (let i = 0; i < n; i++) {
    const s = (i / n) * perimeter;
    const [x, y, nx, ny] = onEdge(s);
    let d = (r() - 0.5) * 3.5;
    for (const o of waves) d += o.amp * Math.sin((o.turns * 2 * Math.PI * s) / perimeter + o.phase);
    points.push([x + nx * d, y + ny * d]);
  }
  return curve(points, true);
}

/** Half the tunnel's width, not counting the waves of its edges (on big screens it grows with `--scale`). */
const TUNNEL_HALF_WIDTH = 26;

/** A tunnel segment: the line it follows and, if it opens like a mouth at the start, by how much. */
export interface TunnelSegment {
  vertices: Point[];
  /** How much wider (in pixels, on each side) the segment is at its start. */
  startWidening?: number;
  /** Over how many pixels of travel it narrows to the normal width. */
  wideningLength?: number;
}

/**
 * Closed outline of a tunnel segment following the line of its `vertices`: both edges move away
 * from the line on each side, with waves of different lengths measured along the path (so a
 * vertical segment waves like a horizontal one) and a fine jitter. If the segment has a widening,
 * it starts wider and narrows smoothly.
 */
function tunnelOutline({ vertices, startWidening = 0, wideningLength = 1 }: TunnelSegment, tunnelRandom: () => number, halfWidth = TUNNEL_HALF_WIDTH): string {
  const center = sampleLine(vertices, 160, 24);
  /** Extra width at a point of the path: the whole widening at the start, nothing at the end of its length. */
  // The mouth grows with the tunnel (it's wider on big screens).
  const wideningAt = (track: number) => startWidening * (halfWidth / TUNNEL_HALF_WIDTH) * Math.pow(Math.max(0, 1 - track / wideningLength), 1.6);
  if (center.length < 2) return '';
  const phasesOnOneSide = [tunnelRandom(), tunnelRandom(), tunnelRandom()].map((phase) => phase * Math.PI * 2);
  const phasesOnOtherSide = [tunnelRandom(), tunnelRandom(), tunnelRandom()].map((phase) => phase * Math.PI * 2);
  const edgeWave = (track: number, phases: number[]) =>
    4 * Math.sin(track / 140 + phases[0]) + 2.5 * Math.sin(track / 53 + phases[1]) + 1.5 * Math.sin(track / 23 + phases[2]);
  const oneSide: Point[] = [], otherSide: Point[] = [];
  let track = 0;
  center.forEach((point, i) => {
    const previous = center[Math.max(0, i - 1)], next = center[Math.min(center.length - 1, i + 1)];
    if (i > 0) track += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    const length = Math.hypot(next[0] - previous[0], next[1] - previous[1]) || 1;
    // Perpendicular to the line at this point.
    const normalX = -(next[1] - previous[1]) / length, normalY = (next[0] - previous[0]) / length;
    const offsetOnOneSide = halfWidth + wideningAt(track) + edgeWave(track, phasesOnOneSide) + (tunnelRandom() - 0.5) * 2;
    const offsetOnOtherSide = halfWidth + wideningAt(track) + edgeWave(track, phasesOnOtherSide) + (tunnelRandom() - 0.5) * 2;
    oneSide.push([point[0] + normalX * offsetOnOneSide, point[1] + normalY * offsetOnOneSide]);
    otherSide.push([point[0] - normalX * offsetOnOtherSide, point[1] - normalY * offsetOnOtherSide]);
  });
  return curve(oneSide, false) + curve(otherSide.reverse(), false).replace(/^M/, 'L') + 'Z';
}

/** Inner shadow filter (the soil casts a shadow into the hollow), shared by all. */
function createFilter() {
  if (document.getElementById('dug-shadow')) return;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <filter id="dug-shadow" x="-5%" y="-5%" width="110%" height="110%">
      <feComponentTransfer in="SourceAlpha" result="fuera"><feFuncA type="table" tableValues="1 0" /></feComponentTransfer>
      <feGaussianBlur in="fuera" stdDeviation="16" result="difusa" />
      <feOffset in="difusa" dy="6" result="caida" />
      <feComposite in="caida" in2="SourceAlpha" operator="in" result="dentro" />
      <feComponentTransfer in="dentro" result="sombra"><feFuncA type="linear" slope="0.4" /></feComponentTransfer>
      <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="sombra" /></feMerge>
    </filter>`;
  document.body.append(svg);
}

/** To give each hollow outline its own id (the tunnel reuses them with `<use>`). */
let hollowsWithId = 0;

/**
 * Creates (or reuses) the shape SVG inside an element and returns its `<path>`. The shadow goes on
 * a `<g>` wrapping the outline, not on the outline itself: that way the tunnel can reuse a hollow's
 * outline without bringing its shadow (see `drawTunnel`).
 */
function shape(container: HTMLElement, cssClass: string): SVGPathElement {
  let svg = container.querySelector<SVGSVGElement>(`:scope > svg.${cssClass}`);
  if (!svg) {
    svg = document.createElementNS(NS, 'svg');
    svg.classList.add(cssClass);
    svg.setAttribute('aria-hidden', 'true');
    const shadowGroup = document.createElementNS(NS, 'g');
    shadowGroup.setAttribute('filter', 'url(#dug-shadow)');
    const path = document.createElementNS(NS, 'path');
    if (cssClass === 'hollow-shape') path.id = `hollow-outline-${++hollowsWithId}`;
    shadowGroup.append(path);
    svg.append(shadowGroup);
    container.prepend(svg);
  }
  return svg.querySelector('path')!;
}

/**
 * Draws the imperfect edges of all the chambers (the hollows) inside `row`, and redoes them when
 * one changes size. The tunnel goes separately (`drawTunnel`), because it depends on where each
 * chamber ended up. Returns a cleanup for whoever unmounts the row.
 */
export function digHollows(row: HTMLElement) {
  createFilter();
  const hollows = [...row.querySelectorAll<HTMLElement>('.hollow')];

  const drawHollow = (hollow: HTMLElement, i: number) => {
    const { offsetWidth: width, offsetHeight: height } = hollow;
    if (!width || !height) return;
    const path = shape(hollow, 'hollow-shape');
    const svg = path.ownerSVGElement!;
    svg.setAttribute('width', String(width + MARGIN * 2));
    svg.setAttribute('height', String(height + MARGIN * 2));
    const seed = 7919 * (i + 1);
    // `data-irregularity` on the hollow makes its waves bigger (the app uses it on small hollows).
    const irregularity = Number(hollow.dataset.irregularity) || 1;
    path.setAttribute('d', hollow.classList.contains('giant') ? rectangularOutline(width, height, seed) : chamberOutline(width, height, seed, irregularity));
    hollow.classList.add('dug');
  };

  // Redraws on the next frame, only once even if several sizes change at once.
  let slope = 0;
  const redraw = () => {
    cancelAnimationFrame(slope);
    slope = requestAnimationFrame(() => hollows.forEach(drawHollow));
  };
  const observer = new ResizeObserver(redraw);
  hollows.forEach((hollow) => observer.observe(hollow));
  redraw();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(slope);
  };
}

/** Position of `element` in pixels from the corner of `container` (adding up the `offsetLeft`/`offsetTop`). */
function positionWithin(element: HTMLElement, container: HTMLElement): Point {
  let x = 0, y = 0;
  for (let current: HTMLElement | null = element; current && current !== container; current = current.offsetParent as HTMLElement | null) {
    x += current.offsetLeft;
    y += current.offsetTop;
  }
  return [x, y];
}

/** Half the tunnel's width on this screen: it grows with the website's scale (`--scale`, big screens). */
function tunnelHalfWidth() {
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale'));
  return TUNNEL_HALF_WIDTH * (scale > 0 ? scale : 1);
}

/**
 * Draws the tunnel behind the chambers of `row`: one outline per segment (points in pixels from
 * the top-left corner of `row`), in an SVG the size of the plane. Always with the same seed, so it
 * doesn't change shape when redrawn.
 *
 * With `withChambers`, the outlines of the row's chambers go in the same SVG as the tunnel, under
 * a single shadow (each with `<use>`, so they follow the outline if the hollow is redrawn), and
 * each hollow's own ones are hidden. If each had its own shadow, the one on the chamber's edge
 * would cross the tunnel's mouth like a line: this way the tunnel enters the chamber without a cut.
 */
export function drawTunnel(row: HTMLElement, segments: TunnelSegment[], planeWidth: number, planeHeight: number, { withChambers = false } = {}) {
  createFilter();
  const path = shape(row, 'tunnel');
  const svg = path.ownerSVGElement!;
  svg.setAttribute('width', String(Math.ceil(planeWidth)));
  svg.setAttribute('height', String(Math.ceil(planeHeight)));
  const tunnelRandom = random(424242);
  const halfWidth = tunnelHalfWidth();
  path.setAttribute('d', segments.map((segment) => tunnelOutline(segment, tunnelRandom, halfWidth)).join(''));
  const shadowGroup = path.parentNode as SVGGElement;
  shadowGroup.querySelectorAll('use').forEach((chamber) => chamber.remove());
  if (withChambers) {
    row.querySelectorAll<HTMLElement>('.hollow').forEach((hollow) => {
      const outline = shape(hollow, 'hollow-shape');
      const [x, y] = positionWithin(hollow, row);
      const chamber = document.createElementNS(NS, 'use');
      chamber.setAttribute('href', `#${outline.id}`);
      chamber.setAttribute('transform', `translate(${x - MARGIN} ${y - MARGIN})`);
      shadowGroup.append(chamber);
    });
  }
  row.classList.toggle('with-chambers-in-tunnel', withChambers);
  row.classList.add('with-tunnel');
}
