import { ChangeDetectorRef, NgZone } from '@angular/core';

import { Gridster } from './gridster';
import { DirTypes, GridType } from './gridsterConfig';
import type { KeyboardDragAction } from './gridsterConfig';
import { GridsterItem } from './gridsterItem';
import { GridsterPush } from './gridsterPush';
import { cancelScroll, pushedPointer, scroll, updateScrollPush } from './gridsterScroll';
import { GridsterSwap } from './gridsterSwap';
import { GridsterUtils } from './gridsterUtils';

const GRIDSTER_ITEM_RESIZABLE_HANDLER_CLASS = 'gridster-item-resizable-handler';

function defaultAnnouncement(action: KeyboardDragAction, item: { x: number; y: number }): string {
  const cell = `column ${item.x + 1}, row ${item.y + 1}`;
  switch (action) {
    case 'grab':
      return `Grabbed at ${cell}. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.`;
    case 'move':
      return `Moved to ${cell}.`;
    case 'drop':
      return `Dropped at ${cell}.`;
    default:
      return `Move cancelled, back at ${cell}.`;
  }
}

enum Direction {
  UP = 'UP',
  DOWN = 'DOWN',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT'
}

export class GridsterDraggable {
  lastMouse = {
    clientX: 0,
    clientY: 0
  };
  offsetLeft: number;
  offsetTop: number;
  /** the last real pointer position of the drag */
  private pointer: Pick<MouseEvent, 'clientX' | 'clientY'> | null = null;
  private scrollListener: (() => void) | null = null;
  margin: number;
  outerMarginTop: number | null;
  outerMarginRight: number | null;
  outerMarginBottom: number | null;
  outerMarginLeft: number | null;
  diffTop: number;
  diffLeft: number;
  originalClientX: number;
  originalClientY: number;
  top: number;
  left: number;
  height: number;
  width: number;
  positionX: number;
  positionY: number;
  positionXBackup: number;
  positionYBackup: number;
  enabled: boolean;
  mousemove: () => void;
  mouseup: () => void;
  mouseleave: () => void;
  contextmenu: () => void;
  nativeDrag: () => void;
  cancelOnBlur: () => void;
  touchmove: () => void;
  touchend: () => void;
  touchcancel: () => void;
  mousedown: () => void;
  touchstart: () => void;
  /** listens to the keys of the item, see toggleKeyboard() */
  keydown: (() => void) | null = null;
  /** the item is moved with the keyboard, see keyboardStart() */
  private keyboard = false;
  /** the cell the arrow keys moved the item to: it can be ahead of the item, where the item cannot go */
  private keyboardCell = { x: 0, y: 0 };
  /** listeners of a keyboard drag, it drops when the item loses focus */
  private keyboardListeners: (() => void)[] = [];
  /** the tabindex the item got from the keyboard drag, and not from the app */
  private ownTabindex = false;
  push: GridsterPush;
  swap: GridsterSwap;
  path: { x: number; y: number }[] = [];
  collision: GridsterItem | boolean = false;

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster,
    private zone: NgZone,
    private cdRef: ChangeDetectorRef
  ) {}

  destroy(): void {
    if ((typeof this.mouseup === 'function' || this.keyboard) && this.gridster) {
      // destroyed mid-drag: no stop event will reach this instance anymore
      cancelScroll();
      this.push?.restoreItems();
      this.swap?.restoreSwapItem();
      this.push?.destroy();
      this.swap?.destroy();
      this.push = this.swap = null!;
      this.gridster.dragInProgress = false;
      this.gridster.movingItem = null;
      this.keyboard = false;
    }
    if (this.gridster?.previewStyle) {
      this.gridster.previewStyle(true);
    }
    this.removeStartListeners();
    this.removeDragListeners();
    this.gridsterItem = this.gridster = this.collision = null!;
  }

  dragStart(e: MouseEvent): void {
    if ((e.which && e.which !== 1) || this.gridster.dragInProgress || this.gridster.dropPending) {
      return;
    }

    this.callStart(e);

    e.stopPropagation();
    e.preventDefault();

    this.resetLastMouse(e);
    this.zone.runOutsideAngular(() => {
      this.mousemove = this.gridsterItem.renderer.listen('document', 'mousemove', this.dragMove);
      // not passive: the move cancels the scroll the touch would start
      this.touchmove = this.gridster.renderer.listen(this.gridster.el, 'touchmove', this.dragMove, { passive: false });
      // scroll events do not bubble: capture them to also see the page and ancestors scroll
      this.scrollListener = GridsterUtils.listenToScroll(this.gridster.el, this.onScroll);
    });
    this.pointer = { clientX: e.clientX, clientY: e.clientY };
    this.mouseup = this.gridsterItem.renderer.listen('document', 'mouseup', this.dragStop);
    this.mouseleave = this.gridsterItem.renderer.listen('document', 'mouseleave', this.dragStop);
    this.contextmenu = this.gridsterItem.renderer.listen('document', 'contextmenu', this.dragStopOnContextMenu);
    this.cancelOnBlur = this.gridsterItem.renderer.listen('window', 'blur', this.dragStop);
    this.touchend = this.gridsterItem.renderer.listen('document', 'touchend', this.dragStop);
    this.touchcancel = this.gridsterItem.renderer.listen('document', 'touchcancel', this.dragStop);
    // the browser would start dragging selected text or an image and stop sending mouse events
    this.nativeDrag = this.gridsterItem.renderer.listen('document', 'dragstart', (event: Event) => event.preventDefault());
    this.startMoving();
    this.originalClientX = e.clientX;
    this.originalClientY = e.clientY;
    if (this.gridster.$options().dirType === DirTypes.RTL) {
      // left is measured from the right edge in RTL, so it grows as the pointer moves left: the pointer is
      // mirrored, and so is the offset (see GridsterUtils.contentOffset)
      this.diffLeft = -e.clientX + this.offsetLeft - this.margin - this.left;
    } else {
      this.diffLeft = e.clientX + this.offsetLeft - this.margin - this.left;
    }
    this.diffTop = e.clientY + this.offsetTop - this.margin - this.top;
  }

  private callStart(e: MouseEvent | KeyboardEvent): void {
    const options = this.gridster.options();
    if (options.draggable && options.draggable.start) {
      options.draggable.start(this.gridsterItem.item(), this.gridsterItem, e as MouseEvent);
    }
  }

  /** the start of a drag, with the pointer or the keyboard */
  private startMoving(): void {
    const $options = this.gridster.$options();
    this.gridsterItem.renderer.addClass(this.gridsterItem.el, 'gridster-item-moving');
    this.gridsterItem.isMoving.set(true);
    this.margin = $options.margin;
    this.outerMarginTop = $options.outerMarginTop;
    this.outerMarginRight = $options.outerMarginRight;
    this.outerMarginBottom = $options.outerMarginBottom;
    this.outerMarginLeft = $options.outerMarginLeft;
    this.setOffsets();
    this.left = this.gridsterItem.left - this.margin;
    this.top = this.gridsterItem.top - this.margin;
    this.width = this.gridsterItem.width;
    this.height = this.gridsterItem.height;
    this.gridster.movingItem = this.gridsterItem.$item();
    this.gridster.previewStyle(true);
    this.push = new GridsterPush(this.gridsterItem, true);
    this.swap = new GridsterSwap(this.gridsterItem);
    this.gridster.dragInProgress = true;
    this.gridster.updateGrid();
    this.path.push({
      x: this.gridsterItem.item().x || 0,
      y: this.gridsterItem.item().y || 0
    });
  }

  dragMove = (e: MouseEvent): void => {
    e.stopPropagation();
    // a touchmove that belongs to a scroll already in progress cannot be cancelled; trying only logs a browser warning
    if (e.cancelable) {
      e.preventDefault();
    }
    GridsterUtils.checkTouchEvent(e);
    this.pointer = { clientX: e.clientX, clientY: e.clientY };

    // get the directions of the mouse event
    const directions = this.getDirections(e);

    // do not change item location when there is no direction to go
    if (directions.length) {
      this.setOffsets();
      const previousMouse = { clientX: this.lastMouse.clientX, clientY: this.lastMouse.clientY };
      // move the item first: whether to scroll depends on where this move puts it, and judging by the
      // previous position missed the move that reached the edge, so the grid only scrolled after another one
      // past the pointer while it stays at the end of the content, see pushedPointer()
      updateScrollPush(this.gridster, e);
      this.placeAfterScroll(pushedPointer(e));
      scroll(this.gridster, this.left, this.top, this.width, this.height, e, previousMouse, this.placeAfterScroll);
    }
  };

  /**
   * The grid, the page or another ancestor scrolled during the drag (the mouse wheel, a touch scroll or
   * the auto-scroll): place the item under the real pointer again, from the current scroll offsets.
   */
  onScroll = (): void => {
    if (!this.gridster?.dragInProgress || !this.pointer) {
      return;
    }
    this.placeAfterScroll(pushedPointer(this.pointer));
  };

  /** places the item from a pointer position and the current scroll offsets, see onScroll() */
  private placeAfterScroll = (position: Pick<MouseEvent, 'clientX' | 'clientY'>): void => {
    this.setOffsets();
    this.calculateItemPositionFromMousePosition(position as MouseEvent);
    // the position can be past the pointer (see pushedPointer): the directions of the next move compare
    // with where the pointer really is
    if (this.pointer) {
      this.lastMouse.clientX = this.pointer.clientX;
      this.lastMouse.clientY = this.pointer.clientY;
    }
  };

  private setOffsets(): void {
    const offset = GridsterUtils.contentOffset(this.gridster);
    this.offsetLeft = offset.left;
    this.offsetTop = offset.top;
  }

  calculateItemPositionFromMousePosition = (e: MouseEvent): void => {
    const options = this.gridster.options();
    if (options.scale) {
      this.calculateItemPositionWithScale(e, options.scale);
    } else {
      this.calculateItemPositionWithoutScale(e);
    }
    if (this.gridster.$options().enableBoundaryControl) {
      this.keepInsideGrid();
    }
    this.calculateItemPosition();
    this.lastMouse.clientX = e.clientX;
    this.lastMouse.clientY = e.clientY;
    this.zone.run(() => this.gridster.updateGrid());
  };

  calculateItemPositionWithScale(e: MouseEvent, scale: number): void {
    if (this.gridster.$options().dirType === DirTypes.RTL) {
      this.left = -(this.originalClientX + (e.clientX - this.originalClientX) / scale) + this.offsetLeft - this.diffLeft;
    } else {
      this.left = this.originalClientX + (e.clientX - this.originalClientX) / scale + this.offsetLeft - this.diffLeft;
    }
    this.top = this.originalClientY + (e.clientY - this.originalClientY) / scale + this.offsetTop - this.diffTop;
  }

  calculateItemPositionWithoutScale(e: MouseEvent): void {
    const isRTL = this.gridster.$options().dirType === DirTypes.RTL;
    if (isRTL) {
      this.left = -e.clientX + this.offsetLeft - this.diffLeft;
    } else {
      this.left = e.clientX + this.offsetLeft - this.diffLeft;
    }

    this.top = e.clientY + this.offsetTop - this.diffTop;
  }

  dragStop = (e: MouseEvent, preventEvent = true): void => {
    if (preventEvent) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (!this.gridster || !this.gridsterItem) {
      return;
    }

    cancelScroll();
    this.removeDragListeners();
    this.stopMoving();
    this.releaseMovingItem();
    this.callStop(e, this.makeDrag, this.cancelDrag);
  };

  /**
   * Keeps or undoes the drag as the stop callback decides. The grid takes no other drag until it has: the
   * late decision would end that one. A callback that throws undoes the drag.
   */
  private callStop(e: Event | null, done: () => void, undone: () => void): void {
    const options = this.gridster.options();
    if (!options.draggable || !options.draggable.stop) {
      done();
      return;
    }
    const gridster = this.gridster;
    const settle = (then: () => void) => (): void => {
      gridster.dropPending = false;
      if (this.gridster) {
        then();
      }
    };
    gridster.dropPending = true;
    let decision: unknown;
    try {
      decision = options.draggable.stop(this.gridsterItem.item(), this.gridsterItem, e as MouseEvent);
    } catch (error) {
      settle(undone)();
      throw error;
    }
    Promise.resolve(decision).then(settle(done), settle(undone));
  }

  /** the end of a drag, with the pointer or the keyboard, before it is kept or undone */
  private stopMoving(): void {
    this.gridsterItem.renderer.removeClass(this.gridsterItem.el, 'gridster-item-moving');
    this.gridsterItem.isMoving.set(false);
    this.gridster.dragInProgress = false;
    this.gridster.updateGrid();
    this.path = [];
    this.resetLastMouse();
  }

  private releaseMovingItem(): void {
    setTimeout(() => {
      if (this.gridster) {
        this.gridster.movingItem = null;
        this.gridster.previewStyle(true);
        this.cdRef.markForCheck();
      }
    });
  }

  dragStopOnContextMenu = (e: MouseEvent): void => {
    this.dragStop(e, false);
  };

  private removeStartListeners(): void {
    this.mousedown?.();
    this.touchstart?.();
    this.mousedown = this.touchstart = null!;
    this.removeKeydown();
  }

  private removeKeydown(): void {
    this.keydown?.();
    this.keydown = null;
    if (this.ownTabindex && this.gridsterItem) {
      this.gridsterItem.renderer.removeAttribute(this.gridsterItem.el, 'tabindex');
      this.ownTabindex = false;
    }
  }

  private removeDragListeners(): void {
    this.keyboardListeners.forEach(remove => remove());
    this.keyboardListeners = [];
    this.scrollListener?.();
    this.scrollListener = null;
    this.pointer = null;
    this.cancelOnBlur?.();
    this.mousemove?.();
    this.mouseup?.();
    this.mouseleave?.();
    this.contextmenu?.();
    this.nativeDrag?.();
    this.touchmove?.();
    this.touchend?.();
    this.touchcancel?.();
    this.cancelOnBlur =
      this.mousemove =
      this.mouseup =
      this.mouseleave =
      this.contextmenu =
      this.nativeDrag =
      this.touchmove =
      this.touchend =
      this.touchcancel =
        null!;
  }

  cancelDrag = (): void => {
    this.gridsterItem.$item().x = this.gridsterItem.item().x || 0;
    this.gridsterItem.$item().y = this.gridsterItem.item().y || 0;
    this.positionX = this.positionXBackup = this.gridsterItem.$item().x;
    this.positionY = this.positionYBackup = this.gridsterItem.$item().y;
    this.gridsterItem.setSize();
    if (this.push) {
      this.push.restoreItems();
    }
    if (this.swap) {
      this.swap.restoreSwapItem();
    }
    if (this.push) {
      this.push.destroy();
      this.push = null!;
    }
    if (this.swap) {
      this.swap.destroy();
      this.swap = null!;
    }
  };

  makeDrag = (): void => {
    const options = this.gridster.options();
    if (
      this.gridster.$options().draggable.dropOverItems &&
      options.draggable &&
      options.draggable.dropOverItemsCallback &&
      this.collision &&
      this.collision !== true &&
      this.collision.$item()
    ) {
      options.draggable.dropOverItemsCallback(this.gridsterItem.item(), this.collision.item(), this.gridster);
    }
    this.collision = false;
    this.gridsterItem.setSize();
    this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
    if (this.push) {
      this.push.setPushedItems();
    }
    if (this.swap) {
      this.swap.setSwapItem();
    }
    if (this.push) {
      this.push.destroy();
      this.push = null!;
    }
    if (this.swap) {
      this.swap.destroy();
      this.swap = null!;
    }
  };

  calculateItemPosition(): void {
    const $item = (this.gridster.movingItem = this.gridsterItem.$item());
    this.positionX = this.gridster.pixelsToPositionX(this.left, Math.round);
    this.positionY = this.gridster.pixelsToPositionY(this.top, Math.round);
    this.positionXBackup = $item.x;
    this.positionYBackup = $item.y;
    $item.x = this.positionX;
    if (this.gridster.checkGridCollision($item)) {
      $item.x = this.positionXBackup;
    }
    $item.y = this.positionY;
    if (this.gridster.checkGridCollision($item)) {
      $item.y = this.positionYBackup;
    }
    this.gridster.gridRenderer.setCellPosition(this.gridsterItem.renderer, this.gridsterItem.el, this.left, this.top);

    if (this.positionXBackup !== $item.x || this.positionYBackup !== $item.y) {
      const lastPosition = this.path[this.path.length - 1];
      let direction = '';
      if (lastPosition.x < $item.x) {
        direction = this.push.fromWest;
      } else if (lastPosition.x > $item.x) {
        direction = this.push.fromEast;
      } else if (lastPosition.y < $item.y) {
        direction = this.push.fromNorth;
      } else if (lastPosition.y > $item.y) {
        direction = this.push.fromSouth;
      }
      const $options = this.gridster.$options();
      this.push.pushItems(direction, $options.disablePushOnDrag, lastPosition);
      this.swap.swapItems();
      this.collision = this.gridster.checkCollision($item);
      if (this.collision) {
        $item.x = this.positionXBackup;
        $item.y = this.positionYBackup;
        if ($options.draggable.dropOverItems && this.collision !== true && this.collision.$item()) {
          this.gridster.movingItem = null;
        }
      } else {
        this.path.push({
          x: $item.x,
          y: $item.y
        });
      }
      this.push.checkPushBack();
    } else {
      // reset the collision when you drag and drop on an adjacent cell that is not empty
      // and go back to the cell you were in from the beginning,
      // this is to prevent `dropOverItemsCallback'
      this.collision = false;
    }
    this.gridster.previewStyle(true);
  }

  toggle(): void {
    const enableDrag = this.gridsterItem.canBeDragged();
    if (!this.enabled && enableDrag) {
      this.enabled = !this.enabled;
      this.mousedown = this.gridsterItem.renderer.listen(this.gridsterItem.el, 'mousedown', this.dragStartDelay);
      // not passive: a drag without delayStart starts on the touch and cancels the scroll it would start
      this.touchstart = this.gridsterItem.renderer.listen(this.gridsterItem.el, 'touchstart', this.dragStartDelay, { passive: false });
    } else if (this.enabled && !enableDrag) {
      this.enabled = !this.enabled;
      this.mousedown();
      this.touchstart();
    }
    this.toggleKeyboard(enableDrag && !!this.gridster.$options().draggable.keyboard);
  }

  /** an item that can be dragged with the keyboard can be focused, and listens to its keys */
  private toggleKeyboard(enable: boolean): void {
    const { el, renderer } = this.gridsterItem;
    if (enable && !this.keydown) {
      this.keydown = renderer.listen(el, 'keydown', this.onKeydown);
      if (!el.hasAttribute('tabindex')) {
        renderer.setAttribute(el, 'tabindex', '0');
        this.ownTabindex = true;
      }
    } else if (!enable && this.keydown) {
      if (this.keyboard) {
        this.keyboardStop(null, false);
      }
      this.removeKeydown();
    }
  }

  /**
   * Space or Enter grabs the focused item and drops it, the arrow keys move it by a cell, Escape puts it back
   * where it was. Keys pressed in the content of the item are its own.
   */
  onKeydown = (e: KeyboardEvent): void => {
    if (e.target !== this.gridsterItem.el || e.altKey || e.ctrlKey || e.metaKey) {
      return;
    }
    const key = e.key;
    if (!this.keyboard) {
      if ((key === ' ' || key === 'Enter') && !e.repeat && !this.gridster.dragInProgress && !this.gridster.dropPending) {
        e.preventDefault();
        e.stopPropagation();
        this.keyboardStart(e);
      }
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (key === ' ' || key === 'Enter' || key === 'Escape') {
      if (!e.repeat) {
        this.keyboardStop(e, key !== 'Escape');
      }
    } else if (moves[key]) {
      this.keyboardMove(moves[key][0], moves[key][1]);
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  private keyboardStart(e: KeyboardEvent): void {
    this.callStart(e);
    this.keyboard = true;
    const { el, renderer } = this.gridsterItem;
    // tabbing away or leaving the window drops the item, as releasing the pointer does
    this.keyboardListeners = [
      // an item taken out of the page loses focus too: it is not dropped then, see destroy()
      renderer.listen(el, 'focusout', (event: FocusEvent) => this.keyboardStop(event, el.isConnected)),
      renderer.listen('window', 'blur', (event: FocusEvent) => this.keyboardStop(event, true))
    ];
    this.startMoving();
    const $item = this.gridsterItem.$item();
    this.keyboardCell = { x: $item.x, y: $item.y };
    this.announce('grab');
  }

  /**
   * Moves the item by a cell, to the right on the screen for a positive x, also in a right-to-left grid. It
   * moves as under a pointer, from cell to cell inside the grid: over an item it cannot push, the preview stays
   * where it can go, and the next key can reach the free cell past it.
   */
  private keyboardMove(x: number, y: number): void {
    const $options = this.gridster.$options();
    const $item = this.gridsterItem.$item();
    if ($options.dirType === DirTypes.RTL) {
      x = -x;
    }
    // as far as a pointer reaches: the grid grows by a cell at its edge along an axis it scrolls, else the
    // item stays in the grid as it is
    const scrolls = this.autoScrolls();
    const columns = scrolls.x ? Math.min(this.gridster.columns + 1, $options.maxCols) : this.gridster.columns;
    const rows = scrolls.y ? Math.min(this.gridster.rows + 1, $options.maxRows) : this.gridster.rows;
    const cell = this.keyboardCell;
    cell.x = Math.min(Math.max(cell.x + x, 0), Math.max(columns - $item.cols, 0));
    cell.y = Math.min(Math.max(cell.y + y, 0), Math.max(rows - $item.rows, 0));
    this.left = this.cellLeft(cell.x);
    this.top = this.cellTop(cell.y);
    if ($options.enableBoundaryControl) {
      this.keepInsideGrid();
      // the cell the limited position starts in; the cell's own position was rounded to whole pixels, maybe down
      cell.x = this.gridster.pixelsToPositionX(this.left + 0.5, Math.floor);
      cell.y = this.gridster.pixelsToPositionY(this.top + 0.5, Math.floor);
      this.left = this.cellLeft(cell.x);
      this.top = this.cellTop(cell.y);
    }
    this.calculateItemPosition();
    this.gridster.updateGrid();
    this.gridsterItem.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    this.announce('move');
  }

  private cellLeft(x: number): number {
    return Math.round(this.gridster.positionXToPixels(x));
  }

  private cellTop(y: number): number {
    return Math.round(this.gridster.positionYToPixels(y));
  }

  /** drops the item where it is, or puts it back where it was; no event when the keyboard drag is turned off */
  private keyboardStop(e: Event | null, drop: boolean): void {
    if (!this.keyboard || !this.gridster) {
      return;
    }
    this.keyboard = false;
    this.removeDragListeners();
    this.stopMoving();
    this.releaseMovingItem();
    const done = (): void => {
      this.makeDrag();
      this.announce('drop');
    };
    const undone = (): void => {
      this.cancelDrag();
      this.announce('cancel');
    };
    if (drop) {
      this.callStop(e, done, undone);
    } else {
      undone();
    }
  }

  /** tells a screen reader where the item is */
  private announce(action: KeyboardDragAction): void {
    if (!this.gridster) {
      return;
    }
    const $item = this.gridsterItem.$item();
    const place = { x: $item.x, y: $item.y };
    const message = this.gridster.$options().draggable.keyboardAnnouncement;
    this.gridster.announcement.set(message ? message(action, this.gridsterItem.item(), place) : defaultAnnouncement(action, place));
  }

  dragStartDelay = (e: MouseEvent): void => {
    const target = e.target as HTMLElement;
    if (target.classList.contains(GRIDSTER_ITEM_RESIZABLE_HANDLER_CLASS)) {
      return;
    }
    if (GridsterUtils.checkContentClassForEvent(this.gridster, e)) {
      return;
    }
    GridsterUtils.checkTouchEvent(e);
    const $options = this.gridster.$options();
    if (!$options.draggable.delayStart) {
      this.dragStart(e);
      return;
    }
    const timeout = setTimeout(() => {
      this.dragStart(e);
      cancelDrag();
      this.cdRef.markForCheck();
    }, $options.draggable.delayStart);
    const cancelMouse = this.gridsterItem.renderer.listen('document', 'mouseup', cancelDrag);
    const cancelMouseLeave = this.gridsterItem.renderer.listen('document', 'mouseleave', cancelDrag);
    const cancelOnBlur = this.gridsterItem.renderer.listen('window', 'blur', cancelDrag);
    const cancelTouchMove = this.gridsterItem.renderer.listen('document', 'touchmove', cancelMove, { passive: true });
    const cancelTouchEnd = this.gridsterItem.renderer.listen('document', 'touchend', cancelDrag);
    const cancelTouchCancel = this.gridsterItem.renderer.listen('document', 'touchcancel', cancelDrag);
    // pressing on selected text or an image starts a browser drag, after which no mouseup is sent:
    // an item drag started then could never be dropped
    const cancelNativeDrag = this.gridsterItem.renderer.listen('document', 'dragstart', cancelDrag);

    function cancelMove(eventMove: MouseEvent): void {
      GridsterUtils.checkTouchEvent(eventMove);
      if (Math.abs(eventMove.clientX - e.clientX) > 9 || Math.abs(eventMove.clientY - e.clientY) > 9) {
        cancelDrag();
      }
    }

    function cancelDrag(): void {
      clearTimeout(timeout);
      cancelOnBlur();
      cancelMouse();
      cancelMouseLeave();
      cancelTouchMove();
      cancelTouchEnd();
      cancelTouchCancel();
      cancelNativeDrag();
    }
  };

  /**
   * Returns the list of directions for given mouse event
   * @param e Mouse event
   * */
  private getDirections(e: MouseEvent) {
    const directions: string[] = [];
    if (this.lastMouse.clientX === 0 && this.lastMouse.clientY === 0) {
      this.lastMouse.clientY = e.clientY;
      this.lastMouse.clientX = e.clientX;
    }
    if (this.lastMouse.clientY > e.clientY) {
      directions.push(Direction.UP);
    }
    if (this.lastMouse.clientY < e.clientY) {
      directions.push(Direction.DOWN);
    }
    if (this.lastMouse.clientX < e.clientX) {
      directions.push(Direction.RIGHT);
    }
    if (this.lastMouse.clientX > e.clientX) {
      directions.push(Direction.LEFT);
    }
    return directions;
  }

  /**
   * Limits the dragged position to the grid. The limit is applied to the position itself, in the grid's
   * own coordinates, so one fast move cannot carry the item over the edge. On an axis where the drag
   * auto-scrolls the grid, the limit is the last possible row or column, so the item can still reach
   * the visible edge, scroll and extend the grid. On any other axis it is the part of the grid that is
   * visible. Neither depends on where the dragged item is, so the limit does not move with it.
   */
  private keepInsideGrid(): void {
    const $options = this.gridster.$options();
    const el = this.gridster.el;
    const outer = (value: number | null): number => ($options.outerMargin ? (value ?? this.margin) : 0);
    const { x: autoScrollsX, y: autoScrollsY } = this.autoScrolls();
    // scrollLeft is negative in a right-to-left grid, where left is measured from the right edge
    const minLeft = autoScrollsX ? 0 : Math.abs(el.scrollLeft);
    const minTop = autoScrollsY ? 0 : el.scrollTop;
    const limitX = autoScrollsX
      ? $options.maxCols * this.gridster.curColWidth - this.margin
      : minLeft + el.clientWidth - outer(this.outerMarginLeft) - outer(this.outerMarginRight);
    const limitY = autoScrollsY
      ? $options.maxRows * this.gridster.curRowHeight - this.margin
      : minTop + el.clientHeight - outer(this.outerMarginTop) - outer(this.outerMarginBottom);
    this.left = Math.max(minLeft, Math.min(this.left, limitX - this.width));
    this.top = Math.max(minTop, Math.min(this.top, limitY - this.height));
  }

  /** the axes along which a drag at the edge scrolls the grid and extends it */
  private autoScrolls(): { x: boolean; y: boolean } {
    const $options = this.gridster.$options();
    const type = $options.gridType;
    // a grid that sets its own size grows with its content and never scrolls
    return {
      x:
        !$options.setGridSize &&
        !$options.disableScrollHorizontal &&
        (type === GridType.Fixed || type === GridType.ScrollHorizontal || type === GridType.HorizontalFixed),
      y:
        !$options.setGridSize &&
        !$options.disableScrollVertical &&
        (type === GridType.Fixed || type === GridType.ScrollVertical || type === GridType.VerticalFixed)
    };
  }

  private resetLastMouse(e?: MouseEvent): void {
    this.lastMouse.clientX = e?.clientX ?? 0;
    this.lastMouse.clientY = e?.clientY ?? 0;
  }
}
