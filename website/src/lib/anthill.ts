// The home page's track: the nest is an anthill in cross-section traveled along its tunnel.
//
// On wide screens the chambers are arranged in floors of `CHAMBERS_PER_FLOOR`, in a zigzag: the
// first floor goes right, at the end the tunnel turns down, the second goes left, goes down again,
// and so on. The mouse wheel (or the trackpad, or a finger) doesn't move the browser's scroll but a
// progress along a trail (`trail.ts`) that passes through each chamber and turns with a curve at
// the end of each floor: the view goes horizontally along the floors and down smoothly in the curves.
//
// A chamber marked with `data-branch` (on the home page, «Encrypted chambers») isn't on the trail:
// it sits in a dead-end branch coming off the side of the previous chamber. On arriving at that
// chamber a floating chevron appears (`.detour.forward`) that takes the view along the branch;
// there, another (`.detour.back`) brings it back, and the wheel also returns it to the trail.
//
// On narrow screens (the same breakpoint as the CSS) the chambers stay in a column traveled with
// normal vertical scrolling, with the branch in its place in the order. Without JavaScript, the CSS
// keeps the usual horizontal row.

import { createTrail, trailDirection, nearestDistance, trailPoint, type Trail, type Point } from './trail';
import { drawTunnel, type TunnelSegment } from './dig';

/** Event the outside (`components/Outside.astro`) sends on `document` when starting to go down to the nest. */
export const ENTER_COLONY_EVENT = 'enter-colony';

/** Chambers on each floor before the tunnel turns down. */
const CHAMBERS_PER_FLOOR = 3;
/** Screens where the chambers go in a column (the same as the CSS's `@media (max-width: 720px)`). */
const NARROW_SCREEN_QUERY = '(max-width: 720px)';

export interface TrackOptions {
  /** When the stops (the chambers with a hole below) change: at the start and when switching from wide to narrow. */
  onStopsChange: (stops: HTMLElement[], goToStop: (index: number) => void) => void;
  /** Every time the view moves: the current stop and how much has been traveled (from 0 to 1). */
  onMove: (stopIndex: number, progress: number) => void;
  /** Chevron to take the branch and chevron to come back from it (optional). */
  branchButton: HTMLButtonElement | null;
  backButton: HTMLButtonElement | null;
  /** Chevron to go back to the surface (outside, `components/Outside.astro`): it floats in the tunnel going down to the first chamber. */
  upButton?: HTMLButtonElement | null;
}

/** Builds the home page's nest track and keeps it up to date when the window is resized. */
export function travelAnthill(nest: HTMLElement, row: HTMLElement, options: TrackOptions) {
  const chambers = [...row.querySelectorAll<HTMLElement>(':scope > .chamber')];
  const branchChamber = chambers.find((chamber) => chamber.hasAttribute('data-branch')) ?? null;
  const forkChamber = branchChamber ? chambers[chambers.indexOf(branchChamber) - 1] ?? null : null;
  const trailChambers = chambers.filter((chamber) => chamber !== branchChamber);
  const narrowScreen = window.matchMedia(NARROW_SCREEN_QUERY);
  const noMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { branchButton, backButton, upButton = null } = options;

  // State of the nest folded into floors (wide screens).
  let isFolded = false;
  let stops: HTMLElement[] = [];
  let mainTrail: Trail = createTrail([[0, 0]], 0);
  /** Distance along the main trail to each stop. */
  let stopDistances: number[] = [];
  let forkDistance = 0;
  let branchTrail: Trail | null = null;
  /** View position (scroll) that shows the branch chamber. */
  let branchChamberView: Point = [0, 0];
  /** Where the chevrons float, on the plane: in the branch tunnel, between the two chambers. */
  let chevronsPlace: Point = [0, 0];
  let progressOnTrail = 0;
  let isOnBranch = false;
  let progressOnBranch = 0;
  let runningAnimation = 0;
  /** Scroll the track set, to notice when the browser moves the nest by itself (Tab, find). */
  let expectedScroll: Point = [0, 0];

  const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

  /** Center of a chamber's hollow, in pixels from the corner of `row`. */
  const hollowCenter = (chamber: HTMLElement): Point => {
    const hollow = chamber.querySelector<HTMLElement>('.hollow') ?? chamber;
    return [chamber.offsetLeft + hollow.offsetLeft + hollow.offsetWidth / 2, chamber.offsetTop + hollow.offsetTop + hollow.offsetHeight / 2];
  };

  /**
   * Places the up chevron in the tunnel coming down from the surface, halfway between the plane's
   * top edge and the first chamber's hollow (in `row` pixels).
   */
  const placeUpButton = (x: number, firstChamber: HTMLElement) => {
    if (!upButton) return;
    const hollow = firstChamber.querySelector<HTMLElement>('.hollow') ?? firstChamber;
    upButton.style.left = `${x}px`;
    upButton.style.top = `${(firstChamber.offsetTop + hollow.offsetTop) / 2}px`;
    upButton.hidden = false;
  };

  /** Leaves the chambers as the CSS places them (horizontal row or column), without positions of their own. */
  const unfold = () => {
    isFolded = false;
    nest.classList.remove('folded-path');
    row.classList.remove('folded');
    row.style.width = row.style.height = '';
    chambers.forEach((chamber) => { chamber.style.left = chamber.style.top = chamber.style.width = chamber.style.height = ''; });
  };

  // ── Wide screens: floors in a zigzag ──

  /** Arranges the chambers in floors, builds the view's trail and draws the tunnel. */
  const foldIntoFloors = (previouslyShownIndex: number, wasOnBranch: boolean) => {
    unfold();
    const viewWidth = nest.clientWidth, floorHeight = nest.clientHeight;
    // Widths measured in the CSS's horizontal row, before taking the chambers out of it.
    const widths = new Map(chambers.map((chamber) => [chamber, chamber.offsetWidth]));
    const floorGap = Math.round(floorHeight * 0.12);
    const branchLength = Math.round(viewWidth * 0.08);
    const positions = new Map<HTMLElement, { x: number; y: number }>();

    // Each floor starts under the previous one's last chamber (centered on it) and moves towards the
    // other side: even ones to the right, odd ones to the left.
    let previousFloorLastCenter: number | null = null;
    const floorCount = Math.ceil(trailChambers.length / CHAMBERS_PER_FLOOR);
    for (let floorNumber = 0; floorNumber < floorCount; floorNumber++) {
      const floor = trailChambers.slice(floorNumber * CHAMBERS_PER_FLOOR, (floorNumber + 1) * CHAMBERS_PER_FLOOR);
      const y = floorNumber * (floorHeight + floorGap);
      const goesRight = floorNumber % 2 === 0;
      let freeEdge = 0;
      floor.forEach((chamber, i) => {
        const width = widths.get(chamber)!;
        const x = i === 0
          ? (previousFloorLastCenter ?? width / 2) - width / 2
          : goesRight ? freeEdge : freeEdge - width;
        freeEdge = goesRight ? x + width : x;
        positions.set(chamber, { x, y });
      });
      const lastOnFloor = floor[floor.length - 1];
      previousFloorLastCenter = positions.get(lastOnFloor)!.x + widths.get(lastOnFloor)! / 2;
    }
    // The branch goes out towards its chamber's free side (the opposite of where the tunnel comes from).
    if (branchChamber && forkChamber) {
      const origin = positions.get(forkChamber)!;
      const originFloor = Math.round(origin.y / (floorHeight + floorGap));
      const towardsRight = originFloor % 2 === 0;
      const branchWidth = widths.get(branchChamber)!;
      positions.set(branchChamber, {
        x: towardsRight ? origin.x + widths.get(forkChamber)! + branchLength : origin.x - branchLength - branchWidth,
        y: origin.y,
      });
    }

    // Everything shifted so nothing is left of the plane's edge, and the plane with room to center any
    // chamber in the view (also the first one and the branch's).
    const centeredViewLeft = (chamber: HTMLElement) => positions.get(chamber)!.x + Math.min(0, widths.get(chamber)! / 2 - viewWidth / 2);
    const centeredViewRight = (chamber: HTMLElement) => positions.get(chamber)!.x + Math.max(widths.get(chamber)!, widths.get(chamber)! / 2 + viewWidth / 2);
    const leftEdge = Math.min(...chambers.map(centeredViewLeft));
    positions.forEach((position) => { position.x -= leftEdge; });
    const planeWidth = Math.max(...chambers.map(centeredViewRight));
    const planeHeight = floorCount * (floorHeight + floorGap) - floorGap;

    isFolded = true;
    nest.classList.add('folded-path');
    row.classList.add('folded');
    row.style.width = `${planeWidth}px`;
    row.style.height = `${planeHeight}px`;
    chambers.forEach((chamber) => {
      const position = positions.get(chamber)!;
      chamber.style.left = `${position.x}px`;
      chamber.style.top = `${position.y}px`;
      chamber.style.width = `${widths.get(chamber)}px`;
      chamber.style.height = `${floorHeight}px`;
    });

    /** Scroll that shows a chamber: centered if it fits, and otherwise from its left edge. */
    const chamberView = (chamber: HTMLElement): Point => {
      const { x, y } = positions.get(chamber)!;
      const width = widths.get(chamber)!;
      const leftSide = width >= viewWidth ? x : x + width / 2 - viewWidth / 2;
      return [clamp(leftSide, 0, Math.max(0, planeWidth - viewWidth)), clamp(y, 0, Math.max(0, planeHeight - floorHeight))];
    };

    stops = trailChambers;
    // The view's curves are short: that way the view stops almost right at the corner chamber.
    mainTrail = createTrail(stops.map(chamberView), Math.min(viewWidth, floorHeight) * 0.22);
    stopDistances = stops.map((chamber) => nearestDistance(mainTrail, chamberView(chamber)));
    if (branchChamber && forkChamber) {
      forkDistance = stopDistances[stops.indexOf(forkChamber)];
      branchChamberView = chamberView(branchChamber);
      // The chevrons float in the branch tunnel, halfway between the two hollows.
      const forkHollow = forkChamber.querySelector<HTMLElement>('.hollow')!;
      const branchHollow = branchChamber.querySelector<HTMLElement>('.hollow')!;
      const hollowEdges = [
        forkChamber.offsetLeft + forkHollow.offsetLeft, forkChamber.offsetLeft + forkHollow.offsetLeft + forkHollow.offsetWidth,
        branchChamber.offsetLeft + branchHollow.offsetLeft, branchChamber.offsetLeft + branchHollow.offsetLeft + branchHollow.offsetWidth,
      ].sort((first, second) => first - second);
      chevronsPlace = [(hollowEdges[1] + hollowEdges[2]) / 2, hollowCenter(forkChamber)[1]];
    }

    // The tunnel comes down from the surface: it starts at the top, in the center of what's seen on
    // entering (under the outside mound's hole, `components/Outside.astro`), open like a narrowing
    // mouth, and goes down to the first chamber. Then it passes through the center of each chamber,
    // and at the end of each floor it leaves through the side the floor was heading to (not the
    // center) and goes down curving to the next floor's first chamber.
    const centers = stops.map(hollowCenter);
    const firstCenterY = centers[0][1];
    const tunnelStart: Point = [chamberView(stops[0])[0] + viewWidth / 2, -24];
    const trailVertices: Point[] = [tunnelStart];
    centers.forEach((center, i) => {
      trailVertices.push(center);
      const isLastOnFloor = i % CHAMBERS_PER_FLOOR === CHAMBERS_PER_FLOOR - 1 && i < centers.length - 1;
      if (!isLastOnFloor) return;
      const floorDirection = Math.floor(i / CHAMBERS_PER_FLOOR) % 2 === 0 ? 1 : -1;
      const hollow = stops[i].querySelector<HTMLElement>('.hollow') ?? stops[i];
      const exitX = center[0] + floorDirection * hollow.offsetWidth * 0.3;
      const next = centers[i + 1];
      trailVertices.push([exitX, center[1]], [exitX, center[1] + (next[1] - center[1]) * 0.5]);
    });
    const tunnelSegments: TunnelSegment[] = [{
      vertices: trailVertices,
      startWidening: 16,
      wideningLength: firstCenterY * 0.6,
    }];
    if (branchChamber && forkChamber) tunnelSegments.push({ vertices: [hollowCenter(forkChamber), hollowCenter(branchChamber)] });
    drawTunnel(row, tunnelSegments, planeWidth, planeHeight, { withChambers: true });
    placeUpButton(tunnelStart[0], stops[0]);

    options.onStopsChange(stops, goToStop);
    progressOnTrail = stopDistances[clamp(previouslyShownIndex, 0, stops.length - 1)];
    isOnBranch = false;
    if (wasOnBranch && branchChamber) {
      progressOnTrail = forkDistance;
      buildBranchTrail();
      isOnBranch = true;
      progressOnBranch = branchTrail!.length;
    }
    showWhereItGoes();
  };

  /** The branch trail: from where the view leaves the main trail to the branch chamber. */
  const buildBranchTrail = () => {
    branchTrail = createTrail([trailPoint(mainTrail, forkDistance), branchChamberView], 0);
  };

  /** Stop nearest to where the view is (on the branch, the fork's). */
  const currentStopIndex = () => {
    let nearestIndex = 0;
    stopDistances.forEach((distance, i) => {
      if (Math.abs(distance - progressOnTrail) < Math.abs(stopDistances[nearestIndex] - progressOnTrail)) nearestIndex = i;
    });
    return nearestIndex;
  };

  /** Moves the nest's scroll to where the view goes and notifies (ant, holes and chevrons). */
  const showWhereItGoes = () => {
    const [x, y] = isOnBranch && branchTrail ? trailPoint(branchTrail, progressOnBranch) : trailPoint(mainTrail, progressOnTrail);
    nest.scrollLeft = x;
    nest.scrollTop = y;
    expectedScroll = [nest.scrollLeft, nest.scrollTop];
    options.onMove(currentStopIndex(), mainTrail.length > 0 ? progressOnTrail / mainTrail.length : 0);
    const isNearFork = !isOnBranch && branchChamber !== null
      && Math.abs(progressOnTrail - forkDistance) < Math.min(nest.clientWidth, nest.clientHeight) * 0.2;
    branchButton?.classList.toggle('visible', isNearFork);
    backButton?.classList.toggle('visible', isOnBranch && branchTrail !== null && progressOnBranch > branchTrail.length * 0.6);
    // The chevrons follow the branch tunnel on screen, without leaving the view.
    const nestRect = nest.getBoundingClientRect();
    const leftOnScreen = clamp(nestRect.left + chevronsPlace[0] - nest.scrollLeft, nestRect.left + 48, nestRect.right - 48);
    const topOnScreen = clamp(nestRect.top + chevronsPlace[1] - nest.scrollTop, nestRect.top + 48, nestRect.bottom - 48);
    for (const button of [branchButton, backButton]) {
      if (!button) continue;
      button.style.left = `${leftOnScreen}px`;
      button.style.top = `${topOnScreen}px`;
    }
  };

  const stopAnimation = () => {
    cancelAnimationFrame(runningAnimation);
    runningAnimation = 0;
  };

  /**
   * Takes a progress from `from` to `until` with a smooth curve (accelerating and braking), frame by
   * frame, so the view follows the tunnel and doesn't cut a straight line. Without animations
   * (system preference), it jumps directly.
   */
  const animateProgress = (from: number, until: number, setProgress: (progress: number) => void, onFinish?: () => void) => {
    stopAnimation();
    if (noMotion.matches || Math.abs(until - from) < 1) {
      setProgress(until);
      showWhereItGoes();
      onFinish?.();
      return;
    }
    const duration = Math.min(1400, 380 + Math.abs(until - from) * 0.22);
    const start = performance.now();
    const advanceOneFrame = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const smoothing = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setProgress(from + (until - from) * smoothing);
      showWhereItGoes();
      if (t < 1) runningAnimation = requestAnimationFrame(advanceOneFrame);
      else {
        runningAnimation = 0;
        onFinish?.();
      }
    };
    runningAnimation = requestAnimationFrame(advanceOneFrame);
  };

  /** Comes back from the branch to the main trail (animated) and then does `after`, if anything. */
  const leaveBranch = (after?: () => void) => {
    animateProgress(progressOnBranch, 0, (progress) => { progressOnBranch = progress; }, () => {
      isOnBranch = false;
      showWhereItGoes();
      after?.();
    });
  };

  /** Takes the view to the fork and from there, along the branch, to its chamber. */
  const enterBranch = () => {
    if (!branchChamber) return;
    animateProgress(progressOnTrail, forkDistance, (progress) => { progressOnTrail = progress; }, () => {
      buildBranchTrail();
      isOnBranch = true;
      progressOnBranch = 0;
      animateProgress(0, branchTrail!.length, (progress) => { progressOnBranch = progress; });
    });
  };

  /** Takes the view to a stop following the tunnel (leaving the branch first, if it's on it). */
  const goToStopFolded = (index: number) => {
    const destination = stopDistances[clamp(index, 0, stops.length - 1)];
    const travelTrail = () => animateProgress(progressOnTrail, destination, (progress) => { progressOnTrail = progress; });
    if (isOnBranch) leaveBranch(travelTrail);
    else travelTrail();
  };

  /** Moves forward (or back, if negative) along the tunnel; on the branch, any movement returns it to the trail. */
  const moveAlongTunnel = (howMuch: number) => {
    stopAnimation();
    if (isOnBranch) {
      progressOnBranch = Math.max(0, progressOnBranch - Math.abs(howMuch));
      if (progressOnBranch === 0) isOnBranch = false;
    } else {
      progressOnTrail = clamp(progressOnTrail + howMuch, 0, mainTrail.length);
    }
    showWhereItGoes();
  };

  /**
   * Direction of the horizontal movement on the current segment: on floors heading left, swiping
   * left on the trackpad moves forward (instead of back).
   */
  const horizontalSegmentDirection = () => {
    if (isOnBranch) return 1;
    const [directionX] = trailDirection(mainTrail, progressOnTrail);
    return directionX < -0.3 ? -1 : 1;
  };

  /**
   * Horizontal direction used during a single gesture (a swipe with its inertia, or a resting
   * finger): chosen at the start and unchanged until release. If it were chosen on every event, at
   * the corner where the tunnel goes from heading right to going down to the left the direction
   * would flip mid-gesture: moving forward leads to the segment heading left, there the same swipe
   * goes back, that returns to the previous segment, which moves forward… and the view shakes at
   * the corner without getting past.
   */
  let gestureDirection: 1 | -1 | null = null;
  let pendingGestureEnd = 0;
  /** Pause without wheel events after which a gesture counts as finished (the trackpad's inertia sends events in a row). */
  const GESTURE_END_PAUSE = 250;
  const horizontalGestureDirection = () => {
    gestureDirection ??= horizontalSegmentDirection();
    return gestureDirection;
  };
  const endGestureAfterPause = () => {
    clearTimeout(pendingGestureEnd);
    pendingGestureEnd = window.setTimeout(() => { gestureDirection = null; }, GESTURE_END_PAUSE);
  };

  // ── Narrow screens: a column with the browser's scroll ──

  /** Leaves the chambers in a column (CSS) and draws the tunnel going down through the center of each one. */
  const straightenInColumn = (previouslyShownIndex: number) => {
    stopAnimation();
    unfold();
    isOnBranch = false;
    branchButton?.classList.remove('visible');
    backButton?.classList.remove('visible');
    stops = chambers;
    const centers = stops.map(hollowCenter);
    // It starts at the top center, under the outside mound's hole, as on wide screens.
    drawTunnel(row, [{ vertices: [[row.offsetWidth / 2, -24], ...centers], startWidening: 16, wideningLength: centers[0][1] * 0.6 }], row.offsetWidth, row.offsetHeight, { withChambers: true });
    placeUpButton(row.offsetWidth / 2, stops[0]);
    options.onStopsChange(stops, goToStop);
    nest.scrollTop = stopScrollInColumn(previouslyShownIndex);
    notifyInColumn();
  };

  /** Scroll that shows a stop in a column; the first one, from the very top (with the tunnel coming down from the surface and its chevron). */
  const stopScrollInColumn = (index: number) => {
    const validIndex = clamp(index, 0, stops.length - 1);
    return validIndex === 0 ? 0 : stops[validIndex].offsetTop;
  };

  /** Current stop and progress according to the vertical scroll (in a column). */
  const notifyInColumn = () => {
    const maxTravel = nest.scrollHeight - nest.clientHeight;
    const readingLine = nest.scrollTop + nest.clientHeight / 3;
    let index = 0;
    stops.forEach((chamber, i) => { if (chamber.offsetTop <= readingLine) index = i; });
    if (nest.scrollTop >= maxTravel - 2) index = stops.length - 1;
    options.onMove(index, maxTravel > 0 ? nest.scrollTop / maxTravel : 0);
  };

  /** Takes the view to a stop, in whatever mode it's in. */
  function goToStop(index: number) {
    if (isFolded) goToStopFolded(index);
    else nest.scrollTo({ top: stopScrollInColumn(index), behavior: noMotion.matches ? 'auto' : 'smooth' });
  }

  /** Index (in `chambers`, the page's order) of the chamber being shown. */
  const shownChamber = () => {
    if (stops.length === 0) return null;
    if (isFolded && isOnBranch) return branchChamber;
    if (isFolded) return stops[currentStopIndex()];
    const readingLine = nest.scrollTop + nest.clientHeight / 3;
    return [...stops].reverse().find((chamber) => chamber.offsetTop <= readingLine) ?? stops[0];
  };

  /** Builds the nest according to the screen width, without losing the chamber being viewed. */
  const build = (chamberToShow: HTMLElement | null) => {
    const goesToBranch = chamberToShow !== null && chamberToShow === branchChamber;
    if (narrowScreen.matches) {
      straightenInColumn(chamberToShow ? Math.max(0, chambers.indexOf(chamberToShow)) : 0);
    } else {
      const trailChamber = goesToBranch ? forkChamber : chamberToShow;
      foldIntoFloors(trailChamber ? Math.max(0, trailChambers.indexOf(trailChamber)) : 0, goesToBranch);
    }
  };

  // ── Events ──

  // The wheel (and the trackpad) moves along the tunnel. If the pointer is over a block with its own
  // scroll that can still move, that scroll is left alone.
  nest.addEventListener('wheel', (event) => {
    if (!isFolded || event.ctrlKey) return;
    const scrollBlock = (event.target as Element).closest<HTMLElement>('.overflows');
    if (scrollBlock) {
      const canMove = event.deltaY > 0
        ? scrollBlock.scrollTop + scrollBlock.clientHeight < scrollBlock.scrollHeight - 1
        : scrollBlock.scrollTop > 0;
      if (canMove) return;
    }
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? nest.clientHeight : 1;
    const isVertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
    moveAlongTunnel((isVertical ? event.deltaY : event.deltaX * horizontalGestureDirection()) * multiplier);
    endGestureAfterPause();
  }, { passive: false });

  // With a finger (wide tablets): swiping moves along the tunnel like the wheel.
  let lastTouch: Point | null = null;
  nest.addEventListener('touchstart', (event) => {
    lastTouch = isFolded && event.touches.length === 1 ? [event.touches[0].clientX, event.touches[0].clientY] : null;
    gestureDirection = null;
  }, { passive: true });
  nest.addEventListener('touchmove', (event) => {
    if (!isFolded || !lastTouch || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const movementX = lastTouch[0] - touch.clientX, movementY = lastTouch[1] - touch.clientY;
    lastTouch = [touch.clientX, touch.clientY];
    event.preventDefault();
    moveAlongTunnel(Math.abs(movementY) >= Math.abs(movementX) ? movementY : movementX * horizontalGestureDirection());
  }, { passive: false });
  nest.addEventListener('touchend', () => {
    lastTouch = null;
    gestureDirection = null;
  });

  // Keyboard: the forward or back keys jump from chamber to chamber along the tunnel. On the branch,
  // any of them (or Escape) goes back to the trail.
  document.addEventListener('keydown', (event) => {
    if (!isFolded || event.metaKey || event.ctrlKey || event.altKey) return;
    const overAControl = (event.target as Element | null)?.closest('button, a, input, select, textarea');
    if (overAControl && (event.key === ' ' || event.key === 'Enter')) return;
    const advances = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key) || (event.key === ' ' && !event.shiftKey);
    const goesBack = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key) || (event.key === ' ' && event.shiftKey);
    if (isOnBranch) {
      if (!advances && !goesBack && event.key !== 'Escape') return;
      leaveBranch();
    } else if (advances) {
      const next = stopDistances.findIndex((distance) => distance > progressOnTrail + 2);
      goToStopFolded(next === -1 ? stops.length - 1 : next);
    } else if (goesBack) {
      const previousOnes = stopDistances.filter((distance) => distance < progressOnTrail - 2);
      goToStopFolded(Math.max(0, previousOnes.length - 1));
    } else if (event.key === 'Home') goToStopFolded(0);
    else if (event.key === 'End') goToStopFolded(stops.length - 1);
    else return;
    event.preventDefault();
  });

  branchButton?.addEventListener('click', enterBranch);
  backButton?.addEventListener('click', () => leaveBranch());
  if (branchChamber && branchButton) branchButton.title = branchChamber.dataset.name ?? '';
  if (forkChamber && backButton) backButton.title = forkChamber.dataset.name ?? '';

  // If the browser moves the nest by itself (Tab to a link in another chamber, find in page), the
  // track updates to the tunnel point nearest to where it ended up.
  nest.addEventListener('scroll', () => {
    if (!isFolded) {
      notifyInColumn();
      return;
    }
    if (runningAnimation || (Math.abs(nest.scrollLeft - expectedScroll[0]) < 2 && Math.abs(nest.scrollTop - expectedScroll[1]) < 2)) return;
    isOnBranch = false;
    progressOnTrail = nearestDistance(mainTrail, [nest.scrollLeft, nest.scrollTop]);
    showWhereItGoes();
  }, { passive: true });

  // When the window is resized (or switches from wide to narrow) it's built again, on the same
  // chamber; only once per frame even if several notices arrive.
  let pendingRebuild = 0;
  const rebuild = () => {
    cancelAnimationFrame(pendingRebuild);
    pendingRebuild = requestAnimationFrame(() => build(shownChamber()));
  };
  window.addEventListener('resize', rebuild);
  narrowScreen.addEventListener('change', rebuild);
  // Fonts and images change the chambers' width: when they finish loading, it's measured again
  // (otherwise, a chamber could end up on top of another).
  document.fonts?.ready.then(rebuild);
  row.querySelectorAll('img').forEach((image) => { if (!image.complete) image.addEventListener('load', rebuild, { once: true }); });

  // When going down from outside (`components/Outside.astro` notifies with `ENTER_COLONY_EVENT`
  // before starting the descent), the view always arrives at the first chamber, without animation:
  // the nest is still off screen. That way it doesn't arrive at another chamber if the view was left
  // elsewhere (a reload or a back navigation the browser restored, or a previous gesture's inertia).
  document.addEventListener(ENTER_COLONY_EVENT, () => {
    stopAnimation();
    if (isFolded) {
      isOnBranch = false;
      progressOnBranch = 0;
      progressOnTrail = 0;
      showWhereItGoes();
    } else {
      nest.scrollTop = 0;
    }
  });

  // Arriving with an #anchor in the address opens that chamber (also the branch's).
  const anchorChamber = location.hash ? chambers.find((chamber) => chamber.id === decodeURIComponent(location.hash.slice(1))) ?? null : null;
  build(anchorChamber);
}
