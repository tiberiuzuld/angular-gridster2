import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import { GridsterUtils } from './gridsterUtils';
import { GridsterResizeEventType } from './gridsterResizeEventType';

let scrollSensitivity: number;
let scrollSpeed: number;
const intervalDuration = 40;
let gridsterElement: HTMLElement | null;
let resizeEvent: boolean | undefined;
let resizeEventType: GridsterResizeEventType | undefined;
let scrollE = false;
let scrollW = false;
let scrollN = false;
let scrollS = false;
let animationH: number | null;
let animationV: number | null = null;
// the real pointer, as of the last move
let pointerX = 0;
let pointerY = 0;
// how far the item was pushed on past the pointer while it was held at the end of the content, so the
// grid grows; until the next move of the pointer
let pushX = 0;
let pushY = 0;
let isRTLScroll = false;
// the scale option: the grid's own pixels are this many screen pixels
let scrollScale = 1;
// whether the grid scrolls, and so can grow, along each axis
let canPushX = false;
let canPushY = false;
// the size of the grid when the push began: the push runs at most one row or column ahead of its growth
let pushStartRows = 0;
let pushStartColumns = 0;
let maxScrollX = Infinity;
let maxScrollY = Infinity;

/**
 * "requestAnimation" frame is widely supported, but some server engines,
 * such as deno currently do not support it so we do a fallback to setTimeout
 */
const hasAnimationFrame = (): boolean => typeof window.requestAnimationFrame === 'function' && typeof window.cancelAnimationFrame === 'function';

const requestAnimation = (callback: (timestamp: number) => void): number =>
  hasAnimationFrame() ? window.requestAnimationFrame(callback) : (setTimeout(() => callback(Date.now()), 50) as unknown as number);

const cancelAnimation = (id: number): void => (hasAnimationFrame() ? window.cancelAnimationFrame(id) : clearTimeout(id));

type Position = Pick<MouseEvent, 'clientX' | 'clientY'>;

type CalculatePosition = (position: Position) => void;

export function scroll(
  gridster: Gridster,
  left: number,
  top: number,
  width: number,
  height: number,
  event: MouseEvent,
  lastMouse: Position,
  calculateItemPosition: CalculatePosition,
  resize?: boolean,
  resizeEventScrollType?: GridsterResizeEventType
): void {
  const $options = gridster.$options();
  scrollSensitivity = $options.scrollSensitivity;
  scrollSpeed = $options.scrollSpeed;
  gridsterElement = gridster.el;
  resizeEvent = resize;
  resizeEventType = resizeEventScrollType;

  const offsetWidth = gridsterElement.offsetWidth;
  const offsetHeight = gridsterElement.offsetHeight;
  const isRTL = $options.dirType === DirTypes.RTL;
  // in RTL left is measured from the right edge, and scrollLeft is 0 there and negative from there on:
  // compare with the scrolled distance
  const offsetLeft = isRTL ? Math.abs(gridsterElement.scrollLeft) : gridsterElement.scrollLeft;
  const offsetTop = gridsterElement.scrollTop;

  const { clientX, clientY } = event;

  updateScrollPush(gridster, event);

  // an item larger than the visible grid always reaches past one of its edges, and would scroll the grid
  // that way whatever the pointer does: for such an item, the pointer decides
  const tallItem = height > offsetHeight - 2 * scrollSensitivity;
  const wideItem = width > offsetWidth - 2 * scrollSensitivity;
  const rect = tallItem || wideItem ? visibleArea() : null;

  if (!$options.disableScrollVertical) {
    const elemTopOffset = rect && tallItem ? clientY - rect.top : top - offsetTop;
    const elemBottomOffset = rect && tallItem ? rect.bottom - clientY : offsetHeight + offsetTop - top - height;

    if (elemBottomOffset < scrollSensitivity) {
      cancelN();
      if (!(resizeEvent && resizeEventType && !resizeEventType.south) && !scrollS) {
        startVerticalScroll(1, calculateItemPosition, gridster);
      }
    } else if (offsetTop > 0 && elemTopOffset < scrollSensitivity) {
      cancelS();
      if (!(resizeEvent && resizeEventType && !resizeEventType.north) && !scrollN) {
        startVerticalScroll(-1, calculateItemPosition, gridster);
      }
    } else if (lastMouse.clientY !== clientY) {
      cancelVerticalScroll();
    }
  }

  if (!$options.disableScrollHorizontal) {
    // left is measured from the start of the grid: from the right edge in RTL
    const pointerFromStart = rect ? (isRTL ? rect.right - clientX : clientX - rect.left) : 0;
    // both on screen: the grid's own pixels differ with the scale option
    const elemRightOffset = rect && wideItem ? rect.width - pointerFromStart : offsetLeft + offsetWidth - left - width;
    const elemLeftOffset = rect && wideItem ? pointerFromStart : left - offsetLeft;

    if (elemRightOffset <= scrollSensitivity) {
      cancelW();
      if (!(resizeEvent && resizeEventType && !resizeEventType.east) && !scrollE) {
        startHorizontalScroll(1, calculateItemPosition, gridster, isRTL);
      }
    } else if (offsetLeft > 0 && elemLeftOffset < scrollSensitivity) {
      cancelE();
      if (!(resizeEvent && resizeEventType && !resizeEventType.west) && !scrollW) {
        startHorizontalScroll(-1, calculateItemPosition, gridster, isRTL);
      }
    } else if (lastMouse.clientX !== clientX) {
      cancelHorizontalScroll();
    }
  }
}

function startVerticalScroll(sign: number, calculateItemPosition: CalculatePosition, gridster: Gridster): void {
  if (sign > 0) {
    scrollS = true;

    const $options = gridster.$options();
    maxScrollY = $options.maxRows * gridster.curRowHeight + $options.margin - gridster.el.offsetHeight;
  } else {
    scrollN = true;
  }

  let lastUpdate: number | undefined;

  const callback = (timestamp: number) => {
    if (lastUpdate === undefined) {
      lastUpdate = timestamp;
      animationV = requestAnimation(callback);
      return;
    }

    if (!gridsterElement) {
      cancelVerticalScroll();
      return;
    }

    const delta = (timestamp - lastUpdate) / intervalDuration;
    lastUpdate = timestamp;

    let top = sign * Math.round(scrollSpeed * delta);
    let reachedEnd = false;

    // clamp top to the remaining distance, never scrolling backwards
    if (scrollN && gridsterElement.scrollTop + top <= 0) {
      top = Math.min(0, -gridsterElement.scrollTop);
      reachedEnd = true;
    } else if (scrollS && gridsterElement.scrollTop + top > maxScrollY) {
      top = Math.max(0, maxScrollY - gridsterElement.scrollTop);
      reachedEnd = true;
    }

    if (top !== 0) {
      const before = gridsterElement.scrollTop;
      const pushBefore = pushY;
      gridsterElement.scrollTop += top;
      const scrolled = gridsterElement.scrollTop - before;
      if (scrolled === 0 && canPushY && pointerAtEdge(sign > 0 ? 'south' : 'north')) {
        // the end of the content, below maxRows: the item goes on past the pointer held at the edge, so the
        // grid grows and scrolls further on the next frames. Not when only the item's edge is near it: it
        // would move or resize on its own (#784, #979)
        if (pushY === 0) {
          pushStartRows = gridster.rows;
        }
        // one row ahead of what the grid grew: an item that cannot move there does not float away
        const limit = (Math.abs(gridster.rows - pushStartRows) + 1) * gridster.curRowHeight * scrollScale;
        // the pointer is on screen: the step in the grid's pixels is scaled
        pushY = Math.sign(top) * Math.min(Math.abs(pushY + top * scrollScale), limit);
      }
      if (scrolled !== 0 || pushY !== pushBefore) {
        // the caller places the item from the current scroll offsets
        calculateItemPosition(scrollPointer());
      } else {
        // nothing scrolled and the push did not change, at its limit or blocked: the next move starts it
        // again if it can
        reachedEnd = true;
      }
    }

    if (reachedEnd) {
      cancelVerticalScroll();
    } else {
      animationV = requestAnimation(callback);
    }
  };
  animationV = requestAnimation(callback);
}

function startHorizontalScroll(sign: number, calculateItemPosition: CalculatePosition, gridster: Gridster, isRTL: boolean): void {
  if (sign > 0) {
    scrollE = true;

    const $options = gridster.$options();
    maxScrollX = $options.maxCols * gridster.curColWidth + $options.margin - gridster.el.offsetWidth;
  } else {
    scrollW = true;
  }

  let lastUpdate: number | undefined;

  const callback = (timestamp: number) => {
    if (lastUpdate === undefined) {
      lastUpdate = timestamp;
      animationH = requestAnimation(callback);
      return;
    }

    if (!gridsterElement) {
      cancelHorizontalScroll();
      return;
    }

    const delta = (timestamp - lastUpdate) / intervalDuration;
    lastUpdate = timestamp;

    let step = sign * Math.round(scrollSpeed * delta);
    let reachedEnd = false;
    // the scrolled distance: scrollLeft is negative in RTL
    const scrolled = isRTL ? -gridsterElement.scrollLeft : gridsterElement.scrollLeft;

    // clamp the step to the remaining distance, never scrolling backwards
    if (scrollW && scrolled + step <= 0) {
      step = Math.min(0, -scrolled);
      reachedEnd = true;
    } else if (scrollE && scrolled + step > maxScrollX) {
      step = Math.max(0, maxScrollX - scrolled);
      reachedEnd = true;
    }

    if (step !== 0) {
      // move the item only by what the grid actually scrolled, see the vertical scroll
      const before = gridsterElement.scrollLeft;
      const pushBefore = pushX;
      const left = isRTL ? -step : step;
      gridsterElement.scrollLeft += left;
      const scrolledLeft = gridsterElement.scrollLeft - before;
      if (scrolledLeft === 0 && canPushX && pointerAtEdge(sign > 0 ? 'end' : 'start')) {
        if (pushX === 0) {
          pushStartColumns = gridster.columns;
        }
        const limit = (Math.abs(gridster.columns - pushStartColumns) + 1) * gridster.curColWidth * scrollScale;
        pushX = Math.sign(left) * Math.min(Math.abs(pushX + left * scrollScale), limit);
      }
      if (scrolledLeft !== 0 || pushX !== pushBefore) {
        calculateItemPosition(scrollPointer());
      } else {
        reachedEnd = true;
      }
    }

    if (reachedEnd) {
      cancelHorizontalScroll();
    } else {
      animationH = requestAnimation(callback);
    }
  };

  animationH = requestAnimation(callback);
}

/** whether the real pointer is within scrollSensitivity of an edge of the grid */
function pointerAtEdge(edge: 'north' | 'south' | 'start' | 'end'): boolean {
  if (!gridsterElement) {
    return false;
  }
  const rect = visibleArea();
  // start and end of the horizontal axis: left and right, swapped in RTL
  const fromLeft = pointerX - rect.left;
  const fromRight = rect.right - pointerX;
  switch (edge) {
    case 'north':
      return pointerY - rect.top < scrollSensitivity;
    case 'south':
      return rect.bottom - pointerY < scrollSensitivity;
    case 'start':
      return (isRTLScroll ? fromRight : fromLeft) < scrollSensitivity;
    case 'end':
      return (isRTLScroll ? fromLeft : fromRight) < scrollSensitivity;
  }
}

/**
 * The part of the grid that shows content, on screen: without its borders and scrollbars, which can be
 * wider than scrollSensitivity (the vertical scrollbar is on the left in RTL)
 */
function visibleArea(): { top: number; bottom: number; left: number; right: number; width: number } {
  const el = gridsterElement!;
  const rect = el.getBoundingClientRect();
  const top = rect.top + el.clientTop * scrollScale;
  const left = rect.left + el.clientLeft * scrollScale;
  const width = el.clientWidth * scrollScale;
  return { top, bottom: top + el.clientHeight * scrollScale, left, right: left + width, width };
}

/** the real pointer, plus how far the item was pushed past it at the end of the content */
function scrollPointer(): Position {
  dropPushAwayFromEdge();
  return { clientX: pointerX + pushX, clientY: pointerY + pushY };
}

/**
 * Where to place a dragged or resized item after the grid or the page scrolled: the real pointer, plus
 * how far the auto-scroll pushed the item past it at the end of the content.
 */
/**
 * Takes a new pointer position: the push past the pointer lasts while the pointer stays at that edge, so
 * small moves of a finger keep it. Call before placing the item from pushedPointer() on a move.
 */
export function updateScrollPush(gridster: Gridster, position: Position): void {
  const $options = gridster.$options();
  gridsterElement = gridster.el;
  scrollSensitivity = $options.scrollSensitivity;
  pointerX = position.clientX;
  pointerY = position.clientY;
  isRTLScroll = $options.dirType === DirTypes.RTL;
  scrollScale = $options.scale || 1;
  // a grid that does not scroll along an axis, or sets its own size, cannot grow there under the pointer
  const axes = GridsterUtils.scrollAxes($options);
  canPushY = axes.y;
  canPushX = axes.x;
  dropPushAwayFromEdge();
}

/** the push lasts while the pointer is at that edge: the pointer or the page can move */
function dropPushAwayFromEdge(): void {
  if (pushY !== 0 && !(canPushY && pointerAtEdge(pushY > 0 ? 'south' : 'north'))) {
    pushY = 0;
  }
  if (pushX !== 0 && !(canPushX && pointerAtEdge(pushX > 0 !== isRTLScroll ? 'end' : 'start'))) {
    pushX = 0;
  }
}

export function pushedPointer(pointer: Position): Position {
  dropPushAwayFromEdge();
  return { clientX: pointer.clientX + pushX, clientY: pointer.clientY + pushY };
}

export function cancelScroll(): void {
  cancelHorizontalScroll();
  cancelVerticalScroll();
  gridsterElement = null;
  pushX = pushY = 0;
}

function cancelHorizontalScroll(): void {
  if (animationH !== null) {
    cancelAnimation(animationH);
  }
  scrollE = false;
  scrollW = false;
}

function cancelVerticalScroll(): void {
  if (animationV !== null) {
    cancelAnimation(animationV);
  }
  scrollN = false;
  scrollS = false;
}

function cancelE(): void {
  if (scrollE) {
    cancelHorizontalScroll();
  }
}

function cancelW(): void {
  if (scrollW) {
    cancelHorizontalScroll();
  }
}

function cancelS(): void {
  if (scrollS) {
    cancelVerticalScroll();
  }
}

function cancelN(): void {
  if (scrollN) {
    cancelVerticalScroll();
  }
}
