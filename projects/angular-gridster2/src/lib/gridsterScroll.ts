import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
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
let lastMouseX = 0;
let lastMouseY = 0;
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

  lastMouseX = clientX;
  lastMouseY = clientY;

  if (!$options.disableScrollVertical) {
    const elemTopOffset = top - offsetTop;
    const elemBottomOffset = offsetHeight + offsetTop - top - height;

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
    const elemRightOffset = offsetLeft + offsetWidth - left - width;
    const elemLeftOffset = left - offsetLeft;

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
      gridsterElement.scrollTop += top;
      lastMouseY += top;
      calculateItemPosition({ clientX: lastMouseX, clientY: lastMouseY });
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
      const left = isRTL ? -step : step;
      gridsterElement.scrollLeft += left;
      lastMouseX += left;
      calculateItemPosition({ clientX: lastMouseX, clientY: lastMouseY });
    }

    if (reachedEnd) {
      cancelHorizontalScroll();
    } else {
      animationH = requestAnimation(callback);
    }
  };

  animationH = requestAnimation(callback);
}

export function cancelScroll(): void {
  cancelHorizontalScroll();
  cancelVerticalScroll();
  gridsterElement = null;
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
