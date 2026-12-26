import { NgZone, signal } from '@angular/core';

import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import { GridsterItem } from './gridsterItem';
import type { KeyboardInteraction } from './gridsterKeyboard';
import { GridsterItemConfig, ResizableHandles } from './gridsterItemConfig';
import { createPush, createPushResize } from './gridsterPushing';
import { GridsterPush } from './gridsterPush';
import { GridsterPushResize } from './gridsterPushResize';
import { GridsterResizeEventType } from './gridsterResizeEventType';
import { GridsterResizeNeighbours } from './gridsterResizeNeighbours';
import { cancelScroll, pushedPointer, scroll, updateScrollPush } from './gridsterScroll';
import { GridsterUtils } from './gridsterUtils';

/**
 * An edge on a grid line, in cells: its pixels, added up from the sizes of the cells and the margins, can come out a
 * hair of a cell off the line, and would be rounded to the next cell (#1048)
 */
const NEAR = 1e-6;
const cellsUp = (cells: number): number => Math.ceil(cells - NEAR);
const cellsDown = (cells: number): number => Math.floor(cells + NEAR);

export class GridsterResizable implements KeyboardInteraction {
  lastMouse = {
    clientX: 0,
    clientY: 0
  };
  itemBackup = { x: 0, y: 0, cols: 0, rows: 0 };
  /** the items at the edges of the resized item, see resizeNeighbours */
  private neighbours: GridsterResizeNeighbours | null = null;
  /** ends the wait of a press for delayStart, see dragStartDelay() */
  private cancelDelay: (() => void) | null = null;
  /** the items resized with this one, with the place and size each had as the resize started, see startGroup() */
  private followers: { item: GridsterItem; x: number; y: number; cols: number; rows: number }[] = [];
  /** the place and size of the resized item as the resize started */
  private groupStart = { x: 0, y: 0, cols: 0, rows: 0 };
  resizeEventScrollType: GridsterResizeEventType = {
    west: false,
    east: false,
    north: false,
    south: false
  };

  /**
   * The direction function may reference any of the `GridsterResizable` class methods, that are
   * responsible for gridster resize when the `dragmove` event is being handled. E.g. it may reference
   * the `handleNorth` method when the north handle is pressed and moved by a mouse.
   */
  private directionFunction: ((event: Pick<MouseEvent, 'clientX' | 'clientY'>) => void) | null = null;

  resizeEnabled = signal<boolean>(false);
  resizableHandles = signal<ResizableHandles>({
    s: false,
    e: false,
    n: false,
    w: false,
    se: false,
    ne: false,
    sw: false,
    nw: false
  });
  mousemove: () => void;
  mouseup: () => void;
  mouseleave: () => void;
  cancelOnBlur: () => void;
  touchmove: () => void;
  /** touches on the resize handles: a template binding cannot say whether the listener is passive */
  private handleTouchStart: (() => void) | null = null;
  touchend: () => void;
  touchcancel: () => void;
  nativeDrag: () => void;
  push: GridsterPush;
  pushResize: GridsterPushResize;
  minHeight: number;
  minWidth: number;
  /** the size of the item as the resize started, in the grid */
  private startSize = { cols: 0, rows: 0 };

  /**
   * maxItemRows and maxItemCols, read as checkGridCollision() reads them, or the size the item had as the resize
   * started if it is larger: the limit stops the item growing, and does not make it smaller. In cells, from the edge
   * that stays: the pixels of the resize are of the cells as they were when it started, and a grid that fits its
   * element changes their size as the item makes it grow.
   */
  private get maxRows(): number {
    return this.largest(this.gridsterItem.$item().maxItemRows, this.gridster.$options().maxItemRows, this.startSize.rows);
  }

  private get maxCols(): number {
    return this.largest(this.gridsterItem.$item().maxItemCols, this.gridster.$options().maxItemCols, this.startSize.cols);
  }

  private largest(own: number | undefined, grid: number, start: number): number {
    const limit = own === undefined ? grid : own;
    return typeof limit === 'number' ? Math.max(limit, start) : Infinity;
  }
  offsetTop: number;
  offsetLeft: number;
  private scrollListener: (() => void) | null = null;
  diffTop: number;
  diffLeft: number;
  diffRight: number;
  diffBottom: number;
  margin: number;
  outerMarginTop: number | null;
  outerMarginRight: number | null;
  outerMarginBottom: number | null;
  outerMarginLeft: number | null;
  originalClientX: number;
  originalClientY: number;
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
  hasRatio: boolean;
  /** the item is resized with the keyboard, see keyboardStart() */
  private keyboard = false;
  /** listeners of a keyboard resize, it ends when the item loses focus */
  private keyboardListeners: (() => void)[] = [];

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster,
    private zone: NgZone
  ) {}

  destroy(): void {
    // a press that waits for delayStart
    this.cancelDelay?.();
    this.cancelDelay = null;
    const resizing = typeof this.mouseup === 'function' || this.keyboard;
    // also after the end, while the stop callback has not decided: nothing would keep or undo the resize
    if ((resizing || this.push || this.pushResize) && this.gridster) {
      this.endGroup(false);
      this.neighbours?.end(false);
      this.neighbours = null;
      this.push?.restoreItems();
      this.pushResize?.restoreItems();
      this.push?.destroy();
      this.pushResize?.destroy();
      this.push = this.pushResize = null!;
    }
    // not after the end: the drag the grid is in by then is another one, as of an item of another grid over it
    if (resizing && this.gridster) {
      this.keyboard = false;
      // destroyed mid-resize: no stop event will reach this instance anymore
      cancelScroll();
      this.gridster.dragInProgress = false;
      this.gridster.movingItem = null;
    }
    this.gridster?.previewStyle();
    this.removeDragListeners();
    this.handleTouchStart?.();
    this.handleTouchStart = null;
    this.gridster = this.gridsterItem = null!;
  }

  dragStart(e: MouseEvent): void {
    if ((e.which && e.which !== 1) || this.gridster.dragInProgress || this.gridster.dropPending) {
      return;
    }
    this.callStart(e);
    e.stopPropagation();
    e.preventDefault();

    this.zone.runOutsideAngular(() => {
      this.mousemove = this.gridsterItem.renderer.listen('document', 'mousemove', this.dragMove);
      this.scrollListener = GridsterUtils.listenToScroll(this.gridster.el, this.onScroll);
      // not passive: the move cancels the scroll the touch would start
      this.touchmove = this.gridster.renderer.listen(this.gridster.el, 'touchmove', this.dragMove, { passive: false });
    });
    this.mouseup = this.gridsterItem.renderer.listen('document', 'mouseup', this.dragStop);
    this.mouseleave = this.gridsterItem.renderer.listen('document', 'mouseleave', this.dragStop);
    this.cancelOnBlur = this.gridsterItem.renderer.listen('window', 'blur', this.dragStop);
    this.touchend = this.gridsterItem.renderer.listen('document', 'touchend', this.dragStop);
    this.touchcancel = this.gridsterItem.renderer.listen('document', 'touchcancel', this.dragStop);
    // the browser would start dragging selected text or an image and stop sending mouse events
    this.nativeDrag = this.gridsterItem.renderer.listen('document', 'dragstart', (event: Event) => event.preventDefault());

    this.startResizing();
    this.lastMouse.clientX = e.clientX;
    this.lastMouse.clientY = e.clientY;
    this.originalClientX = e.clientX;
    this.originalClientY = e.clientY;
    this.diffLeft = e.clientX + this.offsetLeft - this.left;
    this.diffRight = e.clientX + this.offsetLeft - this.right;
    this.diffTop = e.clientY + this.offsetTop - this.top;
    this.diffBottom = e.clientY + this.offsetTop - this.bottom;
    this.directionFromHandle((e.target as HTMLElement).classList);
  }

  private callStart(e: MouseEvent | KeyboardEvent): void {
    const options = this.gridster.options();
    if (options.resizable && options.resizable.start) {
      options.resizable.start(this.gridsterItem.item(), this.gridsterItem, e as MouseEvent);
    }
  }

  /** the start of a resize, with the pointer or the keyboard */
  private startResizing(): void {
    const $options = this.gridster.$options();
    this.gridsterItem.renderer.addClass(this.gridsterItem.el, 'gridster-item-resizing');
    this.gridsterItem.isResizing.set(true);
    this.left = this.gridsterItem.left;
    this.top = this.gridsterItem.top;
    this.width = this.gridsterItem.width;
    this.height = this.gridsterItem.height;
    this.bottom = this.gridsterItem.top + this.gridsterItem.height;
    this.right = this.gridsterItem.left + this.gridsterItem.width;
    this.margin = $options.margin;
    this.outerMarginTop = $options.outerMarginTop;
    this.outerMarginRight = $options.outerMarginRight;
    this.outerMarginBottom = $options.outerMarginBottom;
    this.outerMarginLeft = $options.outerMarginLeft;
    this.setOffsets();
    this.minHeight = this.gridster.positionYToPixels(this.gridsterItem.$item().minItemRows || $options.minItemRows) - this.margin;
    this.minWidth = this.gridster.positionXToPixels(this.gridsterItem.$item().minItemCols || $options.minItemCols) - this.margin;
    this.startSize = { cols: this.gridsterItem.$item().cols, rows: this.gridsterItem.$item().rows };
    this.gridster.movingItem = this.gridsterItem.$item();
    this.gridster.previewStyle();
    this.push = createPush(this.gridsterItem, false, 'resize');
    this.pushResize = createPushResize(this.gridsterItem);
    this.startGroup();
    this.neighbours = new GridsterResizeNeighbours(this.gridsterItem, this.gridster);
    this.neighbours.begin();
    this.gridster.dragInProgress = true;
    this.hasRatio = !!($options.itemAspectRatio || this.gridsterItem.$item().itemAspectRatio);
    this.itemBackup = { x: 0, y: 0, cols: 0, rows: 0 };
    this.gridster.updateGrid();
  }

  /** the edges the pressed handle moves */
  private directionFromHandle(classList: DOMTokenList): void {
    const $options = this.gridster.$options();
    if (classList.contains('handle-n')) {
      this.resizeEventScrollType.north = true;
      this.directionFunction = this.handleNorth;
    } else if (classList.contains('handle-w')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleEast;
      } else {
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleWest;
      }
    } else if (classList.contains('handle-s')) {
      this.resizeEventScrollType.south = true;
      this.directionFunction = this.handleSouth;
    } else if (classList.contains('handle-e')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleWest;
      } else {
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleEast;
      }
    } else if (classList.contains('handle-nw')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.north = true;
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleNorthEast;
      } else {
        this.resizeEventScrollType.north = true;
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleNorthWest;
      }
    } else if (classList.contains('handle-ne')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.north = true;
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleNorthWest;
      } else {
        this.resizeEventScrollType.north = true;
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleNorthEast;
      }
    } else if (classList.contains('handle-sw')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.south = true;
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleSouthEast;
      } else {
        this.resizeEventScrollType.south = true;
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleSouthWest;
      }
    } else if (classList.contains('handle-se')) {
      if ($options.dirType === DirTypes.RTL) {
        this.resizeEventScrollType.south = true;
        this.resizeEventScrollType.west = true;
        this.directionFunction = this.handleSouthWest;
      } else {
        this.resizeEventScrollType.south = true;
        this.resizeEventScrollType.east = true;
        this.directionFunction = this.handleSouthEast;
      }
    }
  }

  dragMove = (e: MouseEvent): void => {
    if (!this.gridster || !this.gridster.dragInProgress || !this.push || !this.pushResize) {
      return;
    }

    if (this.directionFunction === null) {
      throw new Error('The `directionFunction` has not been set before calling `dragMove`.');
    }

    e.stopPropagation();
    // a touchmove that belongs to a scroll already in progress cannot be cancelled; trying only logs a browser warning
    if (e.cancelable) {
      e.preventDefault();
    }
    GridsterUtils.checkTouchEvent(e);
    this.setOffsets();

    // resize first: whether to scroll depends on the size this move gives the item, not the previous one
    // past the pointer while it stays at the end of the content, see pushedPointer()
    updateScrollPush(this.gridster, e);
    this.directionFunction(this.scaled(pushedPointer(e)));
    scroll(this.gridster, this.left, this.top, this.width, this.height, e, this.lastMouse, this.resizeAfterScroll, true, this.resizeEventScrollType);

    this.lastMouse.clientX = e.clientX;
    this.lastMouse.clientY = e.clientY;
    this.zone.run(() => {
      this.gridster.updateGrid();
    });
  };

  dragStop = (e: MouseEvent): void => {
    if (!this.gridster || !this.gridsterItem || !this.push || !this.pushResize) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    cancelScroll();
    this.removeDragListeners();
    this.endResize(e, true, this.makeResize, this.cancelResize);
  };

  /** the end of a resize, with the pointer or the keyboard: keeps it as the stop callback decides, or undoes it */
  private endResize(e: Event | null, keep: boolean, done: () => void, undone: () => void): void {
    this.gridster.settle(() => this.settleResize(e, keep, done, undone));
  }

  private settleResize(e: Event | null, keep: boolean, done: () => void, undone: () => void): void {
    this.gridster.dragInProgress = false;
    this.resizeEventScrollType = {
      west: false,
      east: false,
      north: false,
      south: false
    };
    this.gridster.updateGrid();
    const options = this.gridster.options();
    setTimeout(() => {
      // the item can be gone by then
      if (!this.gridsterItem) {
        return;
      }
      this.gridsterItem.renderer.removeClass(this.gridsterItem.el, 'gridster-item-resizing');
      this.gridsterItem.isResizing.set(false);
      if (this.gridster) {
        this.gridster.movingItem = null;
        this.gridster.previewStyle();
      }
    });
    if (!keep) {
      undone();
    } else if (options.resizable && options.resizable.stop) {
      // no other drag or resize starts until the callback decides: its late decision would end that one
      const gridster = this.gridster;
      const settle = (then: () => void) => (): void => {
        gridster.dropPending = false;
        if (this.gridster) {
          gridster.settle(then);
        }
      };
      gridster.dropPending = true;
      let decision: unknown;
      try {
        decision = options.resizable.stop(this.gridsterItem.item(), this.gridsterItem, e as MouseEvent);
      } catch (error) {
        settle(undone)();
        throw error;
      }
      Promise.resolve(decision).then(settle(done), settle(undone));
    } else {
      done();
    }
  }

  /** the axes along which the keyboard resizes the item: those of its end edges that a handle can move */
  keyboardAxes(): { x: boolean; y: boolean } {
    const handles = this.gridsterItem.getResizableHandles();
    const endOnLeft = this.gridster.$options().dirType === DirTypes.RTL;
    return {
      x: endOnLeft ? !!(handles.w || handles.nw || handles.sw) : !!(handles.e || handles.ne || handles.se),
      y: !!(handles.s || handles.se || handles.sw)
    };
  }

  get keyboardActive(): boolean {
    return this.keyboard;
  }

  keyboardStart(e: KeyboardEvent): void {
    this.callStart(e);
    this.keyboard = true;
    const { el, renderer } = this.gridsterItem;
    // tabbing away or leaving the window ends the resize, as releasing the pointer does; an item taken out of
    // the page loses focus too: its resize is undone then, see destroy()
    this.keyboardListeners = [
      renderer.listen(el, 'focusout', (event: FocusEvent) => this.keyboardStop(event, el.isConnected)),
      renderer.listen('window', 'blur', (event: FocusEvent) => this.keyboardStop(event, true))
    ];
    this.startResizing();
    this.gridsterItem.keyboard.announce('resizeStart');
  }

  /**
   * Moves the end edges of the item by a cell: the right one on the screen for a positive x, the left one in a
   * right-to-left grid, and the bottom one. As far as a pointer reaches: the grid grows by a cell at its edge
   * along an axis it scrolls, else the item stays in the grid as it is.
   */
  keyboardStep(x: number, y: number): void {
    if (!this.push || !this.pushResize) {
      return;
    }
    const $options = this.gridster.$options();
    const $item = this.gridsterItem.$item();
    if ($options.dirType === DirTypes.RTL) {
      x = -x;
    }
    const scrolls = GridsterUtils.autoScrollAxes($options, this.gridster.minSized);
    let columns = scrolls.x ? Math.min(this.gridster.columns + 1, $options.maxCols) : this.gridster.columns;
    let rows = scrolls.y ? Math.min(this.gridster.rows + 1, $options.maxRows) : this.gridster.rows;
    if ($options.enableBoundaryControl) {
      // the visible grid, as for the pointer: see getNewEastPosition() and getNewSouthPosition()
      const box = this.gridster.el.getBoundingClientRect();
      const right = box.right - box.left - 2 * (this.outerMarginRight ?? this.margin);
      const bottom = box.bottom - box.top - 2 * (this.outerMarginBottom ?? this.margin);
      const end = $options.pushItems ? 0 : this.margin;
      columns = Math.min(columns, this.gridster.pixelsToPositionX(right + end, Math.ceil, true));
      rows = Math.min(rows, this.gridster.pixelsToPositionY(bottom + end, Math.ceil, true));
    }
    // only the edges a handle can move: the screen side of the end edge is the left one in a right-to-left grid
    const axes = this.keyboardAxes();
    x = axes.x ? x : 0;
    y = axes.y ? y : 0;
    // a step grows the item up to the limit, or shrinks it; the other axis stays as it is
    const grow = (size: number, step: number, start: number, limit: number): number =>
      step > 0 ? (start + size + step <= limit ? size + step : size) : Math.max(1, size + step);
    let cols = grow($item.cols, x, $item.x, columns);
    let height = grow($item.rows, y, $item.y, rows);
    const ratio = $item.itemAspectRatio || $options.itemAspectRatio;
    if (ratio && (x || y)) {
      // the next size along the step that keeps the ratio, as the pointer reaches by jumping cells
      const sign = x || y;
      cols = $item.cols;
      height = $item.rows;
      for (let next = $item.rows + sign; next >= 1 && (sign < 0 || $item.y + next <= rows); next += sign) {
        const width = next * ratio;
        if (Math.abs(width - Math.round(width)) < 1e-9 && width >= 1) {
          if (sign < 0 || $item.x + width <= columns) {
            cols = Math.round(width);
            height = next;
          }
          break;
        }
      }
    }
    if (cols !== $item.cols || height !== $item.rows) {
      this.makeItemBackup();
      this.resizeEventScrollType = { west: false, east: cols !== $item.cols, north: false, south: height !== $item.rows };
      $item.cols = cols;
      $item.rows = height;
      this.width = this.gridster.positionXToPixels(cols) - this.margin;
      this.height = this.gridster.positionYToPixels(height) - this.margin;
      // the size keeps the ratio already: its pixels would not give it back
      this.check(y ? this.pushResize.fromNorth : this.pushResize.fromWest, false);
      this.resizeEventScrollType = { west: false, east: false, north: false, south: false };
    }
    // the size the item has now: the step may not have been possible, or the aspect ratio changed it
    this.width = this.gridster.positionXToPixels($item.cols) - this.margin;
    this.height = this.gridster.positionYToPixels($item.rows) - this.margin;
    this.right = this.left + this.width;
    this.bottom = this.top + this.height;
    this.setItemWidth(this.width);
    this.setItemHeight(this.height);
    this.gridster.updateGrid();
    this.gridsterItem.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    this.gridsterItem.keyboard.announce('resize');
  }

  /** keeps the new size, or puts the item back as it was; no event when the keyboard resize is turned off */
  keyboardStop(e: Event | null, keep: boolean): void {
    if (!this.keyboard || !this.gridster) {
      return;
    }
    this.keyboard = false;
    this.removeDragListeners();
    const done = (): void => {
      this.makeResize();
      this.gridsterItem.keyboard.announce('resizeEnd');
    };
    const undone = (): void => {
      this.cancelResize();
      this.gridsterItem.keyboard.announce('resizeCancel');
    };
    this.endResize(e, keep, done, undone);
  }

  /** scroll offset of the grid's content, mirrored in RTL like the pointer: see GridsterUtils.contentOffset */
  private setOffsets(): void {
    const offset = GridsterUtils.contentOffset(this.gridster);
    this.offsetLeft = offset.left;
    this.offsetTop = offset.top;
  }

  /**
   * The grid, the page or another ancestor scrolled during the resize (the mouse wheel, a touch scroll or
   * the auto-scroll): size the item to the real pointer again, from the current scroll offsets.
   */
  onScroll = (): void => {
    if (!this.gridster?.dragInProgress || !this.directionFunction || !this.push) {
      return;
    }
    this.resizeAfterScroll(pushedPointer(this.lastMouse));
  };

  /** sizes the item to a pointer position and the current scroll offsets, see onScroll() */
  private resizeAfterScroll = (position: Pick<MouseEvent, 'clientX' | 'clientY'>): void => {
    if (!this.directionFunction) {
      return;
    }
    this.setOffsets();
    this.directionFunction(this.scaled(position));
    // the grid grows with the item: the auto-scroll at the end of the content goes on from its new size
    this.zone.run(() => this.gridster.updateGrid());
  };

  /** a pointer position as a distance from where the resize started, in the grid's own pixels */
  private scaled(position: Pick<MouseEvent, 'clientX' | 'clientY'>): Pick<MouseEvent, 'clientX' | 'clientY'> {
    const scale = this.gridster.$options().scale;
    return {
      clientX: this.originalClientX + (position.clientX - this.originalClientX) / scale,
      clientY: this.originalClientY + (position.clientY - this.originalClientY) / scale
    };
  }

  private removeDragListeners(): void {
    this.keyboardListeners.forEach(remove => remove());
    this.keyboardListeners = [];
    this.scrollListener?.();
    this.scrollListener = null;
    this.mousemove?.();
    this.mouseup?.();
    this.mouseleave?.();
    this.cancelOnBlur?.();
    this.touchmove?.();
    this.touchend?.();
    this.touchcancel?.();
    this.nativeDrag?.();
    this.mousemove = this.mouseup = this.mouseleave = this.cancelOnBlur = this.touchmove = this.touchend = this.touchcancel = this.nativeDrag = null!;
  }

  cancelResize = (): void => {
    const push = this.push;
    const pushResize = this.pushResize;
    if (!push && !pushResize) {
      return;
    }

    const $item = this.gridsterItem.$item();
    const item = this.gridsterItem.item();
    $item.cols = item.cols || 1;
    $item.rows = item.rows || 1;
    $item.x = item.x || 0;
    $item.y = item.y || 0;
    this.gridsterItem.setSize();
    this.endGroup(false);
    this.neighbours?.end(false);
    this.neighbours = null;
    if (push) {
      push.restoreItems();
      push.destroy();
      this.push = null!;
    }
    if (pushResize) {
      pushResize.restoreItems();
      pushResize.destroy();
      this.pushResize = null!;
    }
    this.directionFunction = null;
  };

  makeResize = (): void => {
    const push = this.push;
    const pushResize = this.pushResize;
    if (!push && !pushResize) {
      return;
    }

    this.gridsterItem.setSize();
    this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
    this.endGroup(true);
    this.neighbours?.end(true);
    this.neighbours = null;
    if (push) {
      push.setPushedItems();
      push.destroy();
      this.push = null!;
    }
    if (pushResize) {
      pushResize.setPushedItems();
      pushResize.destroy();
      this.pushResize = null!;
    }
    this.directionFunction = null;
  };

  private check = (direction: string, enforceRatio = true): boolean => {
    if (!this.push || !this.pushResize) {
      return false;
    }

    if (this.hasRatio && enforceRatio) {
      this.enforceAspectRatio();
    }
    if (!this.fits(direction)) {
      const $item = this.gridsterItem.$item();
      const blocked = { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows };
      this.resetItem(this.hasRatio);
      if (!this.hasRatio) {
        this.resizeTowards(blocked, direction);
      }
      // what the size that was asked for pushed goes back, with the items that went along, see pushLine
      this.pushResize.checkPushBack();
      this.push.checkPushBack();
      this.neighbours?.follow();
      return false;
    }
    this.gridster.previewStyle();
    this.pushResize.checkPushBack();
    this.push.checkPushBack();
    // last: the item has its place, and what it pushed is where it stays
    this.neighbours?.follow();
    return true;
  };

  /** Pushes what the item's new size lands on, and tells whether the item can take that size */
  private fits(direction: string): boolean {
    // the cells the items beside it took from it are its own again, see resizeNeighbours
    this.neighbours?.release();
    this.pushResize.pushItems(direction);
    this.push.pushItems(direction, this.gridster.$options().disablePushOnResize);
    return !this.gridster.checkCollision(this.gridsterItem.$item(), true) && this.resizeGroup();
  }

  /**
   * The items of the group of the resized item that it is over or under, on other layers: they are resized
   * with it, see GridsterItemConfig.group. The others of the group are beside it, and are pushed as any item.
   */
  private startGroup(): void {
    const $item = this.gridsterItem.$item();
    const group = this.gridsterItem.item().group;
    this.followers = [];
    this.groupStart = { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows };
    if (group === undefined || group === null) {
      return;
    }
    for (const item of this.gridster.grid) {
      const other = item.$item();
      const over =
        other.x < $item.x + $item.cols && other.x + other.cols > $item.x && other.y < $item.y + $item.rows && other.y + other.rows > $item.y;
      if (item !== this.gridsterItem && item.item().group === group && over) {
        this.followers.push({ item, x: other.x, y: other.y, cols: other.cols, rows: other.rows });
      }
    }
  }

  /**
   * Moves the same edges of the others of the stack by the same cells, when each of them can have that size
   * and is on no item that is not of the group
   * @returns whether they all can
   */
  private resizeGroup(): boolean {
    this.dropGone();
    if (!this.followers.length) {
      return true;
    }
    const $item = this.gridsterItem.$item();
    const start = this.groupStart;
    const members = new Set<GridsterItemConfig>([$item, ...this.followers.map(follower => follower.item.$item())]);
    const places = this.followers.map(follower => ({
      ...follower.item.$item(),
      x: follower.x + $item.x - start.x,
      y: follower.y + $item.y - start.y,
      cols: follower.cols + $item.cols - start.cols,
      rows: follower.rows + $item.rows - start.rows
    }));
    for (const place of places) {
      if (this.gridster.checkGridCollision(place)) {
        return false;
      }
      for (const other of this.gridster.grid) {
        if (!members.has(other.$item()) && this.gridster.checkCollisionTwoItems(other.$item(), place)) {
          return false;
        }
      }
    }
    this.followers.forEach((follower, index) => {
      const $follower = follower.item.$item();
      const place = places[index];
      if ($follower.x !== place.x || $follower.y !== place.y || $follower.cols !== place.cols || $follower.rows !== place.rows) {
        $follower.x = place.x;
        $follower.y = place.y;
        $follower.cols = place.cols;
        $follower.rows = place.rows;
        follower.item.setSize();
      }
    });
    return true;
  }

  /** the items of the stack that the app took away during the resize are not of it anymore */
  private dropGone(): void {
    if (this.followers.length) {
      this.followers = this.followers.filter(follower => this.gridster.grid.includes(follower.item));
    }
  }

  /** the end of the resize for the others of the stack: with the size they have, or the one they had */
  private endGroup(keep: boolean): void {
    this.dropGone();
    for (const follower of this.followers) {
      const item = follower.item;
      if (keep) {
        item.checkItemChanges(item.$item(), item.item());
      } else {
        Object.assign(item.$item(), { x: follower.x, y: follower.y, cols: follower.cols, rows: follower.rows });
        item.setSize();
      }
    }
    this.followers = [];
  }

  /**
   * A resize of more than a cell that ends on a size the item cannot take: the item grows as far towards it as
   * it can, up to what is in the way, and does not stay as it was. With small cells one move of the pointer
   * crosses many of them, and the item would stop that far short of its neighbour (#404).
   */
  private resizeTowards(blocked: { x: number; y: number; cols: number; rows: number }, direction: string): void {
    const $item = this.gridsterItem.$item();
    const from = { ...this.itemBackup };
    // the edges move, each by whole cells, so the ones that stay do not shift by a rounding
    const left = blocked.x - from.x;
    const top = blocked.y - from.y;
    const right = blocked.x + blocked.cols - from.x - from.cols;
    const bottom = blocked.y + blocked.rows - from.y - from.rows;
    const steps = Math.max(Math.abs(left), Math.abs(top), Math.abs(right), Math.abs(bottom));
    const reached = { ...from };
    for (let step = 1; step < steps; step++) {
      $item.x = from.x + Math.round((left * step) / steps);
      $item.y = from.y + Math.round((top * step) / steps);
      $item.cols = from.x + from.cols + Math.round((right * step) / steps) - $item.x;
      $item.rows = from.y + from.rows + Math.round((bottom * step) / steps) - $item.y;
      if (!this.fits(direction)) {
        break;
      }
      this.pushResize.checkPushBack();
      this.push.checkPushBack();
      reached.x = $item.x;
      reached.y = $item.y;
      reached.cols = $item.cols;
      reached.rows = $item.rows;
    }
    $item.x = reached.x;
    $item.y = reached.y;
    $item.cols = reached.cols;
    $item.rows = reached.rows;
    if (reached.x !== from.x) {
      this.left = this.gridster.positionXToPixels(reached.x);
      this.setItemLeft(this.left);
    }
    if (reached.y !== from.y) {
      this.top = this.gridster.positionYToPixels(reached.y);
      this.setItemTop(this.top);
    }
    if (reached.cols !== from.cols) {
      this.setItemWidth(this.gridster.positionXToPixels(reached.cols) - this.margin);
    }
    if (reached.rows !== from.rows) {
      this.setItemHeight(this.gridster.positionYToPixels(reached.rows) - this.margin);
    }
    this.gridster.previewStyle();
  }

  private getNewNorthPosition = (e: MouseEvent): number => {
    this.top = e.clientY + this.offsetTop - this.diffTop;
    this.height = this.bottom - this.top;
    if (this.minHeight > this.height) {
      this.height = this.minHeight;
      this.top = this.bottom - this.minHeight;
    } else if (this.gridster.$options().enableBoundaryControl) {
      this.top = Math.max(0, this.top);
      this.height = this.bottom - this.top;
    }
    const marginTop = this.gridster.$options().pushItems ? this.margin : 0;
    const top = this.gridster.pixelsToPositionY(this.top + marginTop, cellsDown);
    const $item = this.gridsterItem.$item();
    const bottom = $item.y + $item.rows;
    if (bottom - top <= this.maxRows) {
      return top;
    }
    // the edge stops at the largest size of the item, so the other edge of a corner can still move; drawn at its
    // cells, as the cells are now
    this.top = this.gridster.positionYToPixels(bottom - this.maxRows);
    this.height = this.gridster.positionYToPixels(this.maxRows) - this.margin;
    this.bottom = this.top + this.height;
    return bottom - this.maxRows;
  };

  private handleNorth = (e: MouseEvent): void => {
    const newPosition = this.getNewNorthPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y !== newPosition) {
      this.makeItemBackup();
      $item.rows += $item.y - newPosition;
      $item.y = newPosition;
      if (!this.check(this.pushResize.fromSouth)) {
        return;
      }
    }
    this.setItemTop(this.top);
    this.setItemHeight(this.height);
  };

  private getNewWestPosition = (e: MouseEvent): number => {
    const $options = this.gridster.$options();
    const clientX = $options.dirType === DirTypes.RTL ? this.originalClientX + (this.originalClientX - e.clientX) : e.clientX;
    this.left = clientX + this.offsetLeft - this.diffLeft;

    this.width = this.right - this.left;
    if (this.minWidth > this.width) {
      this.width = this.minWidth;
      this.left = this.right - this.minWidth;
    } else if ($options.enableBoundaryControl) {
      this.left = Math.max(0, this.left);
      this.width = this.right - this.left;
    }
    const marginLeft = $options.pushItems ? this.margin : 0;
    const left = this.gridster.pixelsToPositionX(this.left + marginLeft, cellsDown);
    const $item = this.gridsterItem.$item();
    const right = $item.x + $item.cols;
    if (right - left <= this.maxCols) {
      return left;
    }
    // see getNewNorthPosition()
    this.left = this.gridster.positionXToPixels(right - this.maxCols);
    this.width = this.gridster.positionXToPixels(this.maxCols) - this.margin;
    this.right = this.left + this.width;
    return right - this.maxCols;
  };

  private handleWest = (e: MouseEvent): void => {
    const newPosition = this.getNewWestPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.x !== newPosition) {
      this.makeItemBackup();
      $item.cols += $item.x - newPosition;
      $item.x = newPosition;
      if (!this.check(this.pushResize.fromEast)) {
        return;
      }
    }
    this.setItemLeft(this.left);
    this.setItemWidth(this.width);
  };

  /**
   * The columns a width takes, or the line after the last column of an item that ends there. Up to maxCols: the
   * limit of pixelsToPositionX() is the last column an item can start in, one less (#1048).
   */
  private columnsTo(pixels: number): number {
    return Math.min(this.gridster.pixelsToPositionX(pixels, cellsUp, true), this.gridster.$options().maxCols);
  }

  /** the rows a height takes, or the line after the last row of an item, see columnsTo() */
  private rowsTo(pixels: number): number {
    return Math.min(this.gridster.pixelsToPositionY(pixels, cellsUp, true), this.gridster.$options().maxRows);
  }

  private getNewSouthPosition = (e: MouseEvent): number => {
    this.height = e.clientY + this.offsetTop - this.diffBottom - this.top;
    if (this.minHeight > this.height) {
      this.height = this.minHeight;
    }
    const $options = this.gridster.$options();
    // no further than the last row: past it the item would be drawn out of the grid
    this.bottom = Math.min(this.top + this.height, this.gridster.positionYToPixels($options.maxRows) - this.margin);
    this.height = this.bottom - this.top;
    if ($options.enableBoundaryControl) {
      const margin = this.outerMarginBottom ?? this.margin;
      const box = this.gridster.el.getBoundingClientRect();
      this.bottom = Math.min(this.bottom, box.bottom - box.top - 2 * margin);
      this.height = this.bottom - this.top;
    }
    const marginBottom = $options.pushItems ? 0 : this.margin;
    const bottom = this.rowsTo(this.bottom + marginBottom);
    const top = this.gridsterItem.$item().y;
    if (bottom - top <= this.maxRows) {
      return bottom;
    }
    // see getNewNorthPosition()
    this.height = this.gridster.positionYToPixels(this.maxRows) - this.margin;
    this.bottom = this.top + this.height;
    return top + this.maxRows;
  };

  private handleSouth = (e: MouseEvent): void => {
    const newPosition = this.getNewSouthPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y + $item.rows !== newPosition) {
      this.makeItemBackup();
      $item.rows = newPosition - $item.y;
      if (!this.check(this.pushResize.fromNorth)) {
        return;
      }
    }
    this.setItemHeight(this.height);
  };

  private getNewEastPosition = (e: MouseEvent) => {
    const $options = this.gridster.$options();
    const clientX = $options.dirType === DirTypes.RTL ? this.originalClientX + (this.originalClientX - e.clientX) : e.clientX;
    this.width = clientX + this.offsetLeft - this.diffRight - this.left;

    if (this.minWidth > this.width) {
      this.width = this.minWidth;
    }
    // no further than the last column: past it the item would be drawn out of the grid
    this.right = Math.min(this.left + this.width, this.gridster.positionXToPixels($options.maxCols) - this.margin);
    this.width = this.right - this.left;
    if ($options.enableBoundaryControl) {
      const margin = this.outerMarginRight ?? this.margin;
      const box = this.gridster.el.getBoundingClientRect();
      this.right = Math.min(this.right, box.right - box.left - 2 * margin);
      this.width = this.right - this.left;
    }
    const marginRight = $options.pushItems ? 0 : this.margin;
    const right = this.columnsTo(this.right + marginRight);
    const left = this.gridsterItem.$item().x;
    if (right - left <= this.maxCols) {
      return right;
    }
    // see getNewNorthPosition()
    this.width = this.gridster.positionXToPixels(this.maxCols) - this.margin;
    this.right = this.left + this.width;
    return left + this.maxCols;
  };

  private handleEast = (e: MouseEvent): void => {
    const newPosition = this.getNewEastPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.x + $item.cols !== newPosition) {
      this.makeItemBackup();
      $item.cols = newPosition - $item.x;
      if (!this.check(this.pushResize.fromWest)) {
        return;
      }
    }
    this.setItemWidth(this.width);
  };

  private handleNorthWest = (e: MouseEvent): void => {
    const newNorth = this.getNewNorthPosition(e);
    const newWest = this.getNewWestPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y !== newNorth || $item.x !== newWest) {
      this.makeItemBackup();
      $item.rows += $item.y - newNorth;
      $item.y = newNorth;
      $item.cols += $item.x - newWest;
      $item.x = newWest;
      if (!this.check(this.pushResize.fromSouth)) {
        return;
      }
    }
    this.setItemTop(this.top);
    this.setItemHeight(this.height);
    this.setItemLeft(this.left);
    this.setItemWidth(this.width);
  };

  private handleNorthEast = (e: MouseEvent): void => {
    const newNorth = this.getNewNorthPosition(e);
    const newEast = this.getNewEastPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y !== newNorth || $item.x + $item.cols !== newEast) {
      this.makeItemBackup();
      $item.rows += $item.y - newNorth;
      $item.y = newNorth;
      $item.cols = newEast - $item.x;
      if (!this.check(this.pushResize.fromSouth)) {
        return;
      }
    }
    this.setItemTop(this.top);
    this.setItemHeight(this.height);
    this.setItemWidth(this.width);
  };

  private handleSouthWest = (e: MouseEvent): void => {
    const newSouth = this.getNewSouthPosition(e);
    const newWest = this.getNewWestPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y + $item.rows !== newSouth || $item.x !== newWest) {
      this.makeItemBackup();
      $item.rows = newSouth - $item.y;
      $item.cols += $item.x - newWest;
      $item.x = newWest;
      if (!this.check(this.pushResize.fromNorth)) {
        return;
      }
    }
    this.setItemLeft(this.left);
    this.setItemHeight(this.height);
    this.setItemWidth(this.width);
  };

  private handleSouthEast = (e: MouseEvent): void => {
    const newSouth = this.getNewSouthPosition(e);
    const newEast = this.getNewEastPosition(e);
    const $item = this.gridsterItem.$item();
    if ($item.y + $item.rows !== newSouth || $item.x + $item.cols !== newEast) {
      this.makeItemBackup();
      $item.rows = newSouth - $item.y;
      $item.cols = newEast - $item.x;
      if (!this.check(this.pushResize.fromNorth)) {
        return;
      }
    }
    this.setItemHeight(this.height);
    this.setItemWidth(this.width);
  };

  private makeItemBackup() {
    const $item = this.gridsterItem.$item();
    this.itemBackup.x = $item.x;
    this.itemBackup.y = $item.y;
    this.itemBackup.cols = $item.cols;
    this.itemBackup.rows = $item.rows;
  }

  private resetItem(soft = false) {
    const $item = this.gridsterItem.$item();
    if ($item.x !== this.itemBackup.x) {
      $item.x = this.itemBackup.x;
      if (!soft) {
        this.left = this.gridster.positionXToPixels($item.x);
        this.setItemLeft(this.left);
      }
    }
    if ($item.y !== this.itemBackup.y) {
      $item.y = this.itemBackup.y;
      if (!soft) {
        this.top = this.gridster.positionYToPixels($item.y);
        this.setItemTop(this.top);
      }
    }
    if ($item.cols !== this.itemBackup.cols) {
      $item.cols = this.itemBackup.cols;
      if (!soft) {
        this.setItemWidth(this.gridster.positionXToPixels($item.cols) - this.margin);
      }
    }
    if ($item.rows !== this.itemBackup.rows) {
      $item.rows = this.itemBackup.rows;
      if (!soft) {
        this.setItemHeight(this.gridster.positionYToPixels($item.rows) - this.margin);
      }
    }
  }

  toggle(): void {
    const enabled = this.gridsterItem.canBeResized();
    this.resizeEnabled.set(enabled);
    if (enabled && !this.handleTouchStart) {
      // not passive: a resize without delayStart starts on the touch and cancels the scroll it would start
      // in Angular's zone, as the template bindings of the handles: toggle can run outside it, on a resize
      this.handleTouchStart = this.zone.run(() =>
        this.gridsterItem.renderer.listen(this.gridsterItem.el, 'touchstart', this.onHandleTouchStart, { passive: false })
      );
    } else if (!enabled && this.handleTouchStart) {
      this.handleTouchStart();
      this.handleTouchStart = null;
    }
    this.resizableHandles.set(this.gridsterItem.getResizableHandles());
  }

  private onHandleTouchStart = (e: TouchEvent): void => {
    const target = e.target as Element;
    // this item's own handles: a touch on a handle of an item in a grid nested inside it bubbles here too
    if (target.classList?.contains('gridster-item-resizable-handler') && target.parentElement === this.gridsterItem.el) {
      this.dragStartDelay(e);
    }
  };

  dragStartDelay(e: MouseEvent | TouchEvent): void {
    GridsterUtils.checkTouchEvent(e);

    if (!this.gridster.$options().resizable.delayStart) {
      this.dragStart(e as MouseEvent);
      return;
    }

    // one wait at a time: a second press, as of a second finger, takes the place of the first
    this.cancelDelay?.();
    const forget = (): void => {
      if (this.cancelDelay === cancelDrag) {
        this.cancelDelay = null;
      }
    };
    const timeout = setTimeout(() => {
      cancelDrag();
      this.dragStart(e as MouseEvent);
    }, this.gridster.$options().resizable.delayStart);

    const { cancelMouse, cancelMouseLeave, cancelOnBlur, cancelTouchMove, cancelTouchEnd, cancelTouchCancel } = this.zone.runOutsideAngular(() => {
      // Note: all of these events are being added within the `<root>` zone since they all
      // don't do any view updates and don't require Angular running change detection.
      // All event listeners call `cancelDrag` once the event is dispatched, the `cancelDrag`
      // is responsible only for removing event listeners.

      const cancelMouse = this.gridsterItem.renderer.listen('document', 'mouseup', cancelDrag);
      const cancelMouseLeave = this.gridsterItem.renderer.listen('document', 'mouseleave', cancelDrag);
      const cancelOnBlur = this.gridsterItem.renderer.listen('window', 'blur', cancelDrag);
      const cancelTouchMove = this.gridsterItem.renderer.listen('document', 'touchmove', cancelMove, { passive: true });
      const cancelTouchEnd = this.gridsterItem.renderer.listen('document', 'touchend', cancelDrag);
      const cancelTouchCancel = this.gridsterItem.renderer.listen('document', 'touchcancel', cancelDrag);
      return {
        cancelMouse,
        cancelMouseLeave,
        cancelOnBlur,
        cancelTouchMove,
        cancelTouchEnd,
        cancelTouchCancel
      };
    });

    function cancelMove(eventMove: MouseEvent): void {
      GridsterUtils.checkTouchEvent(eventMove);
      if (Math.abs(eventMove.clientX - (e as MouseEvent).clientX) > 9 || Math.abs(eventMove.clientY - (e as MouseEvent).clientY) > 9) {
        cancelDrag();
      }
    }

    function cancelDrag(): void {
      forget();
      clearTimeout(timeout);
      cancelOnBlur();
      cancelMouse();
      cancelMouseLeave();
      cancelTouchMove();
      cancelTouchEnd();
      cancelTouchCancel();
    }
    // the item can be taken away while the press waits, see destroy()
    this.cancelDelay = cancelDrag;
  }

  setItemTop(top: number): void {
    this.gridster.gridRenderer.setCellPosition(this.gridsterItem.renderer, this.gridsterItem.el, this.left, top);
  }

  setItemLeft(left: number): void {
    this.gridster.gridRenderer.setCellPosition(this.gridsterItem.renderer, this.gridsterItem.el, left, this.top);
  }

  setItemHeight(height: number): void {
    this.gridsterItem.renderer.setStyle(this.gridsterItem.el, 'height', height + 'px');
  }

  setItemWidth(width: number): void {
    this.gridsterItem.renderer.setStyle(this.gridsterItem.el, 'width', width + 'px');
  }

  /**
   * Enforces the aspect ratio by recalculating grid positions based on current pixel dimensions
   */
  private enforceAspectRatio(): void {
    const $options = this.gridster.$options();
    const $item = this.gridsterItem.$item();
    const aspectRatio = $item.itemAspectRatio || $options.itemAspectRatio;
    if (!aspectRatio) {
      return;
    }

    // Calculate target ratio considering column/row dimensions
    const targetRatio = aspectRatio * (this.gridster.curColWidth / this.gridster.curRowHeight);
    // the ratio is of the cells, and an item is its cells less a margin: the side worked out from the other one
    // adds the margin before it scales, else in cells that are not square it ends off the ratio by a cell
    const widthFor = (height: number): number => (height + this.margin) * targetRatio - this.margin;
    const heightFor = (width: number): number => (width + this.margin) / targetRatio - this.margin;

    // Get min/max dimensions
    const minCols = $item.minItemCols || $options.minItemCols;
    const minRows = $item.minItemRows || $options.minItemRows;
    const minWidth = this.gridster.positionXToPixels(minCols) - this.margin;
    const minHeight = this.gridster.positionYToPixels(minRows) - this.margin;

    // the largest size of the edges, see maxRows
    const maxWidth = this.gridster.positionXToPixels(this.maxCols) - this.margin;
    const maxHeight = this.gridster.positionYToPixels(this.maxRows) - this.margin;

    let newWidth = this.width;
    let newHeight = this.height;

    // For north/south resize, prioritize height and calculate width
    if (this.resizeEventScrollType.north || this.resizeEventScrollType.south) {
      newWidth = widthFor(this.height);

      // Check width constraints
      if (newWidth < minWidth) {
        newWidth = minWidth;
        newHeight = heightFor(minWidth);
      } else if (newWidth > maxWidth) {
        newWidth = maxWidth;
        newHeight = heightFor(maxWidth);
      }
    }
    // For east/west resize, prioritize width and calculate height
    else if (this.resizeEventScrollType.east || this.resizeEventScrollType.west) {
      newHeight = heightFor(this.width);

      // Check height constraints
      if (newHeight < minHeight) {
        newHeight = minHeight;
        newWidth = widthFor(minHeight);
      } else if (newHeight > maxHeight) {
        newHeight = maxHeight;
        newWidth = widthFor(maxHeight);
      }
    }

    // Ensure we don't exceed grid boundaries
    if ($options.enableBoundaryControl) {
      const box = this.gridster.el.getBoundingClientRect();
      const margin = Math.max(
        this.outerMarginTop || this.margin,
        this.outerMarginRight || this.margin,
        this.outerMarginBottom || this.margin,
        this.outerMarginLeft || this.margin
      );

      const maxRight = box.width - 2 * margin;
      const maxBottom = box.height - 2 * margin;

      if (this.resizeEventScrollType.west) {
        if (this.right - newWidth < 0) {
          newWidth = this.right;
          newHeight = heightFor(newWidth);
        }
      } else if (this.resizeEventScrollType.east) {
        if (this.left + newWidth > maxRight) {
          newWidth = maxRight - this.left;
          newHeight = heightFor(newWidth);
        }
      }

      if (this.resizeEventScrollType.north) {
        if (this.bottom - newHeight < 0) {
          newHeight = this.bottom;
          newWidth = widthFor(newHeight);
        }
      } else if (this.resizeEventScrollType.south) {
        if (this.top + newHeight > maxBottom) {
          newHeight = maxBottom - this.top;
          newWidth = widthFor(newHeight);
        }
      }
    }

    // Update dimensions and positions
    this.width = newWidth;
    this.height = newHeight;

    if (this.resizeEventScrollType.west) {
      this.left = this.right - this.width;
    }
    if (this.resizeEventScrollType.north) {
      this.top = this.bottom - this.height;
    }

    // Update grid positions
    const marginRight = $options.pushItems ? this.margin : 0;
    const marginBottom = $options.pushItems ? this.margin : 0;

    // the edges the handle does not move stay on their lines: the start of the item follows from its size, and
    // rounded apart from it, it could take the cell beyond the edge that stays
    const right = $item.x + $item.cols;
    const bottom = $item.y + $item.rows;
    $item.cols = this.columnsTo(this.width + marginRight);
    $item.rows = this.rowsTo(this.height + marginBottom);
    if (this.resizeEventScrollType.west) {
      $item.x = right - $item.cols;
    }
    if (this.resizeEventScrollType.north) {
      $item.y = bottom - $item.rows;
    }
    this.limitRatio(aspectRatio);

    // Update visual dimensions
    this.setItemTop(this.top);
    this.setItemLeft(this.left);
    this.setItemWidth(this.width);
    this.setItemHeight(this.height);
  }

  /**
   * An item with an aspect ratio at the edge of the grid takes the largest size of its ratio that has room from
   * the edges the handle does not move. The side worked out from the other one can end out of the grid, or a
   * cell off the ratio: the pointer going on would not mend that, as the edge stops at the last cell (#1048).
   */
  private limitRatio(aspectRatio: number): void {
    const $options = this.gridster.$options();
    const $item = this.gridsterItem.$item();
    const { west, north } = this.resizeEventScrollType;
    const from = this.itemBackup;
    const right = from.x + from.cols;
    const bottom = from.y + from.rows;
    const maxCols = west ? right : $options.maxCols - from.x;
    const maxRows = north ? bottom : $options.maxRows - from.y;
    if ($item.cols < maxCols && $item.rows < maxRows) {
      return;
    }

    let { cols, rows } = from;
    for (let size = Math.min($item.rows, maxRows); size > 0; size--) {
      const width = Math.round(size * aspectRatio);
      // the ratio as checkGridCollision() reads it
      if (width <= Math.min($item.cols, maxCols) && width / size === aspectRatio) {
        // made smaller, the item keeps its size until the pointer is at the next one, as away from the edge
        if (size >= rows || (width === $item.cols && size === $item.rows)) {
          cols = width;
          rows = size;
        }
        break;
      }
    }
    $item.cols = cols;
    $item.rows = rows;
    $item.x = west ? right - cols : from.x;
    $item.y = north ? bottom - rows : from.y;

    // and it is drawn no larger than that
    this.width = Math.min(this.width, this.gridster.positionXToPixels(cols) - this.margin);
    this.height = Math.min(this.height, this.gridster.positionYToPixels(rows) - this.margin);
    if (west) {
      this.left = this.right - this.width;
    }
    if (north) {
      this.top = this.bottom - this.height;
    }
  }
}
