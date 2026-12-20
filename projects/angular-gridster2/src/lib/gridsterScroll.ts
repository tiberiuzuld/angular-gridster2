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
  // a drag along one axis does not scroll along the other, see Draggable.axis
  const axis = resize ? undefined : $options.draggable?.axis;

  if (!$options.disableScrollVertical && axis !== 'x') {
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

  if (!$options.disableScrollHorizontal && axis !== 'y') {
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

  gridsterRef = gridster;
  placeItem = calculateItemPosition;
  containersY = !$options.disableScrollVertical && axis !== 'x';
  containersX = !$options.disableScrollHorizontal && axis !== 'y';
  // a scrollSpeed of 0 turns the auto-scroll off, of the containers too
  if ($options.scrollContainers && scrollSpeed > 0) {
    startContainerScroll();
  }
}

/** the page and the containers of the grid that scroll, scrolled while the pointer is at one of their edges */
let animationC: number | null = null;
// the grid being dragged in: whether it can still grow under the item
let gridsterRef: Gridster | null = null;
// places the item after the grid scrolled: for the grid's scroll started by the containers' one
let placeItem: CalculatePosition | null = null;
// the axes along which the containers can be scrolled: not where the options turn the scroll off
let containersX = false;
let containersY = false;

/**
 * Scrolls the page or a scrolling container of the grid while the pointer is held at one of its edges: the
 * grid's own scroll goes first, and a container takes over where the grid cannot scroll further. The item
 * follows from the scroll events, see listenToScroll() in the callers.
 */
function startContainerScroll(): void {
  if (animationC !== null || !containerEdges().length) {
    return;
  }
  let lastUpdate: number | undefined;
  const callback = (timestamp: number) => {
    animationC = null;
    const edges = containerEdges();
    if (!edges.length) {
      return;
    }
    if (lastUpdate !== undefined) {
      const step = Math.max(Math.round(scrollSpeed * ((timestamp - lastUpdate) / intervalDuration)), 1);
      // a container brought the grid's edge to the pointer held still: the grid takes over
      edges.forEach(startGridScrollAtPointer);
      // the grid scrolls first: a container waits while the grid scrolls the same way and can scroll further
      const waiting = edges.filter(gridScrollsToward);
      lastPush = { x: pushX, y: pushY, rows: gridsterRef?.rows ?? 0, columns: gridsterRef?.columns ?? 0 };
      const scrolled = scrollContainers(
        edges.filter(edge => !waiting.includes(edge)),
        step
      );
      // nothing can scroll further that way, and the grid is not about to stop: the next move of the pointer
      // starts it again if it can
      if (!scrolled && !waiting.length) {
        return;
      }
    }
    lastUpdate = timestamp;
    animationC = requestAnimation(callback);
  };
  animationC = requestAnimation(callback);
}

interface ContainerEdge {
  el: Element;
  axis: 'x' | 'y';
  sign: number;
}

/** an element that can scroll the grid: a container with an overflow that scrolls, or the page */
interface Scroller {
  el: Element;
  x: boolean;
  y: boolean;
  page: boolean;
}

// the scrollers of the grid, innermost first, for the drag: their overflow does not change during it
let scrollers: Scroller[] | null = null;
// whether the page's vertical scrollbar is on the left, in a right-to-left page: for the drag
let pageScrollbarLeft = false;
// the scrollers whose scroll does not move the grid: sticky, fixed or not its containing block
const stillScrollers = { x: new Set<Element>(), y: new Set<Element>() };

function getScrollers(grid: HTMLElement): Scroller[] {
  if (scrollers) {
    return scrollers;
  }
  const list: Scroller[] = [];
  const $page = document.scrollingElement;
  const html = document.documentElement;
  const rootStyle = getComputedStyle(html);
  // body has its own overflow only when html has one: otherwise body's is the viewport's
  const bodyScrolls = rootStyle.overflowX !== 'visible' || rootStyle.overflowY !== 'visible';
  for (let el = GridsterUtils.flatParent(grid); el && el !== $page && el !== html; el = GridsterUtils.flatParent(el)) {
    if (el === document.body && !bodyScrolls) {
      continue;
    }
    const style = getComputedStyle(el);
    const y = isScrollable(style.overflowY);
    const x = isScrollable(style.overflowX);
    if (x || y) {
      list.push({ el, x, y, page: false });
    }
  }
  if ($page) {
    // the viewport takes the overflow of html, or of body when html's is visible: hidden or clip lock it
    const bodyStyle = document.body ? getComputedStyle(document.body) : rootStyle;
    const viewport = (axis: 'overflowX' | 'overflowY') => (rootStyle[axis] === 'visible' ? bodyStyle[axis] : rootStyle[axis]);
    const locked = (overflow: string) => overflow === 'hidden' || overflow === 'clip';
    list.push({ el: $page, x: !locked(viewport('overflowX')), y: !locked(viewport('overflowY')), page: true });
  }
  // Firefox puts the scrollbar of a right-to-left page on the left, Chrome on the right. html starts after a
  // scrollbar on the left, where its box is, the scroll of the page undone; and there is no element on it
  const scrollbar = window.innerWidth - html.clientWidth;
  if (getComputedStyle(html).direction === 'rtl' && scrollbar > 0) {
    const y = html.clientHeight / 2;
    pageScrollbarLeft =
      html.getBoundingClientRect().left + window.scrollX >= scrollbar - 0.5 ||
      (!!document.elementFromPoint && !document.elementFromPoint(1, y) && !!document.elementFromPoint(window.innerWidth - 1, y));
  }
  return (scrollers = list);
}

/**
 * The edges the pointer is at, of the containers of the grid that scroll, innermost first, and of the page
 * last. Not in a direction the resize does not go.
 */
function containerEdges(): ContainerEdge[] {
  const edges: ContainerEdge[] = [];
  const grid = gridsterElement;
  if (!grid) {
    return edges;
  }
  const allowed = (direction: 'north' | 'south' | 'east' | 'west'): boolean => !(resizeEvent && resizeEventType && !resizeEventType[direction]);
  // first: they find the side of the page's scrollbar, see pageArea()
  const list = getScrollers(grid);
  const page = pageArea();
  // a pointer past the window is at its edge: also at the edge of a container that ends there
  const x = Math.min(Math.max(pointerX, page.left), page.right);
  const y = Math.min(Math.max(pointerY, page.top), page.bottom);
  // the box of each container, with and without its borders and scrollbars: a container clips the ones in it
  const boxes = list.map(scroller => (scroller.page ? { outer: page, inner: page } : containerBox(scroller.el)));
  for (let i = 0; i < list.length; i++) {
    const scroller = list[i];
    const el = scroller.el;
    const scrollsY = containersY && scroller.y && el.scrollHeight > el.clientHeight && !stillScrollers.y.has(el);
    const scrollsX = containersX && scroller.x && el.scrollWidth > el.clientWidth && !stillScrollers.x.has(el);
    if (!scrollsY && !scrollsX) {
      continue;
    }
    // the part that shows content, from which the edges are measured: as far as the window and the
    // containers further out show it
    let area = intersect(boxes[i].inner, page);
    let outer = intersect(boxes[i].outer, page);
    for (let j = i + 1; j < list.length; j++) {
      area = intersect(area, boxes[j].inner);
      outer = intersect(outer, boxes[j].inner);
    }
    // the pointer is in the container, its borders and scrollbars included: on them, it is past the edge
    if (!scroller.page && (x < outer.left || x > outer.right || y < outer.top || y > outer.bottom)) {
      continue;
    }
    if (scrollsY) {
      if (y > area.bottom - scrollSensitivity && allowed('south')) {
        edges.push({ el, axis: 'y', sign: 1 });
      } else if (y < area.top + scrollSensitivity && allowed('north')) {
        edges.push({ el, axis: 'y', sign: -1 });
      }
    }
    if (scrollsX) {
      // the sign is on screen: right is east, also in RTL
      if (x > area.right - scrollSensitivity && allowed(isRTLScroll ? 'west' : 'east')) {
        edges.push({ el, axis: 'x', sign: 1 });
      } else if (x < area.left + scrollSensitivity && allowed(isRTLScroll ? 'east' : 'west')) {
        edges.push({ el, axis: 'x', sign: -1 });
      }
    }
  }
  return edges;
}

interface Area {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** the box of a container on screen, and the part of it that shows content: without its borders and scrollbars */
function containerBox(el: Element): { outer: Area; inner: Area } {
  const rect = el.getBoundingClientRect();
  const scaleX = el instanceof HTMLElement && el.offsetWidth ? rect.width / el.offsetWidth : 1;
  const scaleY = el instanceof HTMLElement && el.offsetHeight ? rect.height / el.offsetHeight : 1;
  const top = rect.top + el.clientTop * scaleY;
  const left = rect.left + el.clientLeft * scaleX;
  return {
    outer: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
    inner: { top, bottom: top + el.clientHeight * scaleY, left, right: left + el.clientWidth * scaleX }
  };
}

function intersect(a: Area, b: Area): Area {
  return { top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom), left: Math.max(a.left, b.left), right: Math.min(a.right, b.right) };
}

/**
 * The viewport, without the page's scrollbars: the part that shows, when the page is pinch-zoomed
 */
function pageArea(): Area {
  const html = document.documentElement;
  // in quirks mode body scrolls the page, and html is as high as the content
  const quirks = document.compatMode === 'BackCompat';
  const width = quirks ? window.innerWidth : html.clientWidth;
  const height = quirks ? window.innerHeight : html.clientHeight;
  const visual = window.visualViewport;
  const top = visual ? visual.offsetTop : 0;
  let left = visual ? visual.offsetLeft : 0;
  // the vertical scrollbar of a right-to-left page can be on the left, see getScrollers()
  if (pageScrollbarLeft) {
    left += Math.max(window.innerWidth - width, 0);
  }
  return {
    top,
    bottom: top + (visual ? Math.min(visual.height, height) : height),
    left,
    right: left + (visual ? Math.min(visual.width, width) : width)
  };
}

/** whether the grid can scroll itself further toward an edge on screen */
function gridHasRoom(axis: 'x' | 'y', sign: number): boolean {
  const el = gridsterElement;
  // the grid hides its overflow along the axis it does not scroll along
  if (!el || !isScrollable(getComputedStyle(el)[axis === 'y' ? 'overflowY' : 'overflowX'])) {
    return false;
  }
  // the limits of the grid's own scroll, see startVerticalScroll() and startHorizontalScroll(): from this grid
  const $options = gridsterRef?.$options();
  const limitY = $options && gridsterRef ? $options.maxRows * gridsterRef.curRowHeight + $options.margin - el.offsetHeight : Infinity;
  const limitX = $options && gridsterRef ? $options.maxCols * gridsterRef.curColWidth + $options.margin - el.offsetWidth : Infinity;
  if (axis === 'y') {
    return sign > 0 ? el.scrollTop < Math.min(limitY, el.scrollHeight - el.clientHeight) - 0.5 : el.scrollTop > 0.5;
  }
  // right on screen is the end of the grid, the start in RTL, where scrollLeft is negative
  const scrolled = Math.abs(el.scrollLeft);
  return sign > 0 !== isRTLScroll ? scrolled < Math.min(limitX, el.scrollWidth - el.clientWidth) - 0.5 : scrolled > 0.5;
}

/**
 * Starts the grid's own scroll toward a container's edge when the pointer is at the grid's edge there and the
 * grid can scroll further: the grid goes first, also when a container scrolled its edge to the pointer.
 */
function startGridScrollAtPointer(edge: ContainerEdge): void {
  const grid = gridsterRef;
  if (!grid || !placeItem || !gridHasRoom(edge.axis, edge.sign)) {
    return;
  }
  if (edge.axis === 'y') {
    if (!scrollN && !scrollS && pointerAtEdge(edge.sign > 0 ? 'south' : 'north')) {
      startVerticalScroll(edge.sign, placeItem, grid);
    }
    return;
  }
  // the sign of the grid's scroll is toward its end: left on screen in RTL
  const towardEnd = edge.sign > 0 !== isRTLScroll;
  if (!scrollE && !scrollW && pointerAtEdge(towardEnd ? 'end' : 'start')) {
    startHorizontalScroll(towardEnd ? 1 : -1, placeItem, grid, isRTLScroll);
  }
}

/**
 * Whether the grid scrolls itself toward a container's edge, and can still scroll further that way: a grid
 * at its end starts its scroll again on every move, and would hold the container back.
 */
function gridScrollsToward(edge: ContainerEdge): boolean {
  if (!gridsterElement) {
    return false;
  }
  if (edge.axis === 'y') {
    // at the end of its content, a grid that pushes the item on past the pointer grows, up to maxRows
    const grows = edge.sign > 0 && canPushY && pushY > 0 && !!gridsterRef && gridsterRef.rows < gridsterRef.$options().maxRows && gridGrows();
    return (edge.sign > 0 ? scrollS : scrollN) && (grows || gridHasRoom('y', edge.sign));
  }
  // right on screen is the end of the grid, the start in RTL
  const towardEnd = edge.sign > 0 !== isRTLScroll;
  const grows =
    towardEnd &&
    canPushX &&
    pushX !== 0 &&
    pushX > 0 !== isRTLScroll &&
    !!gridsterRef &&
    gridsterRef.columns < gridsterRef.$options().maxCols &&
    gridGrows();
  return (towardEnd ? scrollE : scrollW) && (grows || gridHasRoom('x', edge.sign));
}

// the push and the size of the grid at the previous frame of the containers' scroll
let lastPush = { x: 0, y: 0, rows: 0, columns: 0 };

/** whether the push or the size of the grid changed since the previous frame: a blocked item holds still */
function gridGrows(): boolean {
  if (!gridsterRef) {
    return false;
  }
  return pushX !== lastPush.x || pushY !== lastPush.y || gridsterRef.rows !== lastPush.rows || gridsterRef.columns !== lastPush.columns;
}

function isScrollable(overflow: string): boolean {
  return overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay';
}

/** sets a scroll offset at once, also where the page or the container asks for smooth scrolling */
function setScroll(el: Element, axis: 'x' | 'y', value: number): void {
  if (typeof el.scrollTo === 'function') {
    // instant, whatever scroll-behavior the page or the container asks for
    el.scrollTo(axis === 'y' ? { top: value, behavior: 'instant' } : { left: value, behavior: 'instant' });
  } else if (axis === 'y') {
    el.scrollTop = value;
  } else {
    el.scrollLeft = value;
  }
}

/**
 * Scrolls, along each axis, the innermost container at whose edge the pointer is that can still scroll that
 * way and moves the grid when it scrolls. Returns whether anything scrolled.
 */
function scrollContainers(edges: ContainerEdge[], step: number): boolean {
  let scrolledX = false;
  let scrolledY = false;
  for (const edge of edges) {
    if (edge.axis === 'y' ? scrolledY : scrolledX) {
      continue;
    }
    const offset = (): number => (edge.axis === 'y' ? edge.el.scrollTop : edge.el.scrollLeft);
    const gridAt = (): number => {
      const rect = gridsterElement!.getBoundingClientRect();
      return edge.axis === 'y' ? rect.top : rect.left;
    };
    unsnap(edge.el);
    const before = offset();
    const gridBefore = gridAt();
    setScroll(edge.el, edge.axis, before + edge.sign * step);
    if (offset() === before) {
      continue;
    }
    if (gridAt() === gridBefore) {
      // the grid did not move: it is sticky, fixed or placed outside this container. Not this one again
      setScroll(edge.el, edge.axis, before);
      stillScrollers[edge.axis].add(edge.el);
      continue;
    }
    if (edge.axis === 'y') {
      scrolledY = true;
    } else {
      scrolledX = true;
    }
  }
  return scrolledX || scrolledY;
}

// the containers whose scroll snapping is off for the drag, with their own scroll-snap-type
const unsnapped = new Map<HTMLElement, string>();

/**
 * Turns the scroll snapping of a container off until the drag ends: it would snap each step back. Snapping on
 * the page is on html, also when body scrolls it in quirks mode.
 */
function unsnap(el: Element): void {
  const target = el === document.scrollingElement ? document.documentElement : el;
  if (!(target instanceof HTMLElement) || unsnapped.has(target)) {
    return;
  }
  const snap = getComputedStyle(target).scrollSnapType;
  if (snap && snap !== 'none') {
    unsnapped.set(target, target.style.scrollSnapType);
    target.style.scrollSnapType = 'none';
  }
}

function cancelContainerScroll(): void {
  for (const [el, snap] of unsnapped) {
    el.style.scrollSnapType = snap;
  }
  unsnapped.clear();
  if (animationC !== null) {
    cancelAnimation(animationC);
    animationC = null;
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
  const axes = GridsterUtils.scrollAxes($options, gridster.minSized);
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
  cancelContainerScroll();
  gridsterElement = null;
  gridsterRef = null;
  scrollers = null;
  pageScrollbarLeft = false;
  maxScrollX = maxScrollY = Infinity;
  stillScrollers.x.clear();
  stillScrollers.y.clear();
  placeItem = null;
  lastPush = { x: 0, y: 0, rows: 0, columns: 0 };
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
