import { ChangeDetectorRef, NgZone } from '@angular/core';

import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import { DragOutDrop, GridsterDragOut, moveToGrid, roomIn } from './gridsterDragOut';
import { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig } from './gridsterItemConfig';
import type { KeyboardInteraction } from './gridsterKeyboard';
import { createPush, createSwap } from './gridsterPushing';
import { GridsterPush } from './gridsterPush';
import { canBePushed } from './gridsterPushPlan';
import { cancelScroll, pushedPointer, scroll, updateScrollPush } from './gridsterScroll';
import { GridsterSwap } from './gridsterSwap';
import { GridsterUtils } from './gridsterUtils';

const GRIDSTER_ITEM_RESIZABLE_HANDLER_CLASS = 'gridster-item-resizable-handler';

enum Direction {
  UP = 'UP',
  DOWN = 'DOWN',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT'
}

export class GridsterDraggable implements KeyboardInteraction {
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
  /** the cell the drag started from: the place on the axis it does not move along, see Draggable.axis */
  private startCell = { x: 0, y: 0 };
  private collisionCell = { x: 0, y: 0 };
  /** the drag set the transition of the item, see Draggable.movingClass: an inline one of the app stays */
  private setTransition = false;
  private appTransition = '';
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
  /** the item is moved with the keyboard, see keyboardStart() */
  private keyboard = false;
  /** the cell the arrow keys moved the item to: it can be ahead of the item, where the item cannot go */
  private keyboardCell = { x: 0, y: 0 };
  /** listeners of a keyboard drag, it drops when the item loses focus */
  private keyboardListeners: (() => void)[] = [];
  push: GridsterPush;
  swap: GridsterSwap;
  path: { x: number; y: number }[] = [];
  collision: GridsterItem | boolean = false;
  /** the item outside its grid, see Draggable.dragOut */
  private out: GridsterDragOut | null = null;
  /** where the drop inserts the item, see Draggable.insertLine */
  /** ends the wait of a press for delayStart, see dragStartDelay() */
  private cancelDelay: (() => void) | null = null;
  /** the other items of the group of the dragged item, with the cells and the pixels they started the drag at */
  private followers: { item: GridsterItem; x: number; y: number; left: number; top: number }[] = [];
  /** where the dragged item was drawn as the drag started */
  private groupStart = { left: 0, top: 0 };
  private insert: { x: number; y: number; column: boolean } | null = null;

  /** a drop outside the grid that waits for the stop callback */
  private dropped: DragOutDrop | null = null;

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster,
    private zone: NgZone,
    private cdRef: ChangeDetectorRef
  ) {}

  destroy(): void {
    // dropped on another grid, and the stop callback will not decide anymore: that grid goes back
    this.dropped?.undo();
    this.dropped = null;
    // a press that waits for delayStart
    this.cancelDelay?.();
    this.cancelDelay = null;
    const dragging = typeof this.mouseup === 'function' || this.keyboard;
    // also after the drop, while the stop callback has not decided: nothing would keep or undo the drag
    if ((dragging || this.push || this.swap) && this.gridster) {
      this.endGroup(false);
      this.push?.restoreItems();
      this.swap?.restoreSwapItem();
      this.push?.destroy();
      this.swap?.destroy();
      this.push = this.swap = null!;
      if (this.insert) {
        // the line this drag shows, see Draggable.insertLine: nothing else takes it away after the drop
        this.insert = null;
        this.gridster.insertLine = null;
      }
    }
    // not after the drop: the drag the grid is in by then is another one, as of an item of another grid over it
    if (dragging && this.gridster) {
      // destroyed mid-drag: no stop event will reach this instance anymore
      cancelScroll();
      this.gridster.dragReach = null;
      this.gridster.dragInProgress = false;
      this.gridster.movingItem = null;
      this.gridster.insertLine = null;
      this.keyboard = false;
      this.out?.end()?.undo();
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
    if (this.gridster.$options().draggable.dragOut) {
      this.out = new GridsterDragOut(this.gridsterItem, this.gridster);
      this.out.start(this.pointer);
    }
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
    if ($options.draggable.movingClass !== false) {
      this.gridsterItem.renderer.addClass(this.gridsterItem.el, 'gridster-item-moving');
    } else {
      // what the class does for the item itself: it follows the pointer with no transition
      this.appTransition = this.gridsterItem.el.style.transition;
      this.gridsterItem.renderer.setStyle(this.gridsterItem.el, 'transition', 'none');
      this.setTransition = true;
    }
    this.gridsterItem.isMoving.set(true);
    this.margin = $options.margin;
    this.outerMarginTop = $options.outerMarginTop;
    this.outerMarginRight = $options.outerMarginRight;
    this.outerMarginBottom = $options.outerMarginBottom;
    this.outerMarginLeft = $options.outerMarginLeft;
    this.setOffsets();
    this.left = this.gridsterItem.left - this.margin;
    this.top = this.gridsterItem.top - this.margin;
    this.startCell = { x: this.gridsterItem.$item().x, y: this.gridsterItem.$item().y };
    this.width = this.gridsterItem.width;
    this.height = this.gridsterItem.height;
    this.gridster.movingItem = this.gridsterItem.$item();
    this.gridster.previewStyle(true);
    this.collision = false;
    this.insert = null;
    this.push = createPush(this.gridsterItem, true, 'drag');
    this.swap = createSwap(this.gridsterItem);
    this.startGroup();
    this.push.companions = new Set(this.followers.map(follower => follower.item));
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
    // along one axis the pointer does not scroll or grow the grid along the other, see keepAxis()
    const axis = this.gridster.$options().draggable.axis;
    const pointer = {
      clientX: axis === 'y' ? this.originalClientX : e.clientX,
      clientY: axis === 'x' ? this.originalClientY : e.clientY
    };
    this.pointer = pointer;
    if (this.moveOutside(pointer)) {
      return;
    }

    // get the directions of the mouse event
    const directions = this.getDirections(pointer as MouseEvent);

    // do not change item location when there is no direction to go
    if (directions.length) {
      this.setOffsets();
      const previousMouse = { clientX: this.lastMouse.clientX, clientY: this.lastMouse.clientY };
      // move the item first: whether to scroll depends on where this move puts it, and judging by the
      // previous position missed the move that reached the edge, so the grid only scrolled after another one
      // past the pointer while it stays at the end of the content, see pushedPointer()
      updateScrollPush(this.gridster, pointer);
      this.placeAfterScroll(pushedPointer(pointer));
      scroll(this.gridster, this.left, this.top, this.width, this.height, pointer as MouseEvent, previousMouse, this.placeAfterScroll);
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
    if (this.out?.active) {
      // fixed to the window: other cells of the grid under it are under it now
      this.out.move(this.pointer);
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
    // after the limit to the grid, which could move it along the axis it does not move along
    this.keepAxis();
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
    const dropped = this.out?.end() ?? null;
    this.out = null;
    this.gridster.settle(() => this.settleDrop(e, dropped));
  };

  private settleDrop(e: MouseEvent, dropped: DragOutDrop | null): void {
    this.dropped = dropped;
    this.stopMoving();
    this.releaseMovingItem();
    if (!dropped) {
      this.callStop(e, this.makeDrag, this.cancelDrag);
    } else if (e.type === 'mouseup' || e.type === 'touchend') {
      this.callStop(
        e,
        () => this.dropOutside(dropped, e),
        () => {
          dropped.undo();
          this.cancelDrag();
        }
      );
    } else {
      // the drag ended with no drop: the window lost the pointer or the focus
      dropped.undo();
      this.cancelDrag();
    }
  }

  /**
   * The item goes outside its grid with the pointer, or stays there, see Draggable.dragOut: its grid shows as
   * before the drag, and the grid under it shows where it would go.
   * @returns whether the item is outside
   */
  private moveOutside(pointer: Pick<MouseEvent, 'clientX' | 'clientY'>): boolean {
    const out = this.out;
    if (!out) {
      return false;
    }
    if (!out.isOutside(pointer)) {
      if (out.active) {
        out.end()?.undo();
        this.gridster.movingItem = this.gridsterItem.$item();
      }
      return false;
    }
    if (!out.active) {
      cancelScroll();
      // the grid as it was: the item is not in it
      this.gridster.dragReach = null;
      this.cancelDrag(true);
      this.path = [{ x: this.gridsterItem.$item().x, y: this.gridsterItem.$item().y }];
      this.gridster.movingItem = null;
      this.gridster.previewStyle(true);
      this.zone.run(() => this.gridster.updateGrid());
    }
    out.companions = this.companions();
    out.move(pointer);
    this.lastMouse.clientX = pointer.clientX;
    this.lastMouse.clientY = pointer.clientY;
    return true;
  }

  /** the drop of an item outside its grid: on a grid that takes it, at a free place, or anywhere else */
  private dropOutside(dropped: DragOutDrop, e: MouseEvent): void {
    this.dropped = null;
    const item = this.gridsterItem.item();
    const itemComponent = this.gridsterItem;
    const from = this.gridster;
    const others = this.companions();
    // its grid stays as it was: the app moves the item
    this.cancelDrag();
    const { target, place } = dropped;
    if (target && place) {
      dropped.keep();
      // the grids move the item when they know their lists, and the app when they do not
      moveToGrid(item, place, from, target);
      target.options().itemDropCallback?.(item, place, from, target);
      // the others of the group go with it, each as far from it as it was, or to the first free cells
      const taken: GridsterItemConfig[] = [{ ...item, ...place }];
      for (const other of others) {
        const room = roomIn(target, { ...other.item, x: place.x + other.x, y: place.y + other.y }, taken);
        if (room) {
          taken.push({ ...other.item, ...room });
          moveToGrid(other.item, room, from, target);
          target.options().itemDropCallback?.(other.item, room, from, target);
        }
      }
      return;
    }
    dropped.undo();
    if (!target) {
      from.options().draggable?.dropOutsideCallback?.(item, itemComponent, e);
    }
  }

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
        gridster.settle(then);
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
  /** the other items of the group of the dragged item, see GridsterItemConfig.group */
  private startGroup(): void {
    // of the item of the app: the copy the grid works on has only what the grid uses
    const group = this.gridsterItem.item().group;
    this.followers = [];
    if (group === undefined || group === null || this.gridster.$options().draggable.insertLine) {
      return;
    }
    const moving = this.gridster.$options().draggable.movingClass !== false;
    for (const item of this.gridster.grid) {
      if (item !== this.gridsterItem && item.item().group === group) {
        this.followers.push({ item, x: item.$item().x, y: item.$item().y, left: item.left - this.margin, top: item.top - this.margin });
        if (moving) {
          // they follow the pointer with no transition, as the dragged item does
          item.renderer.addClass(item.el, 'gridster-item-moving');
        }
      }
    }
    this.groupStart = { left: this.left, top: this.top };
  }

  /**
   * Whether the group has room where the dragged item is now: each of the others, moved by the same cells, is in
   * the grid and on no item that is not of the group. They take those cells if so, out of the way of the push
   * of the dragged item.
   */
  private placeGroup(): boolean {
    this.dropGone();
    if (!this.followers.length) {
      return true;
    }
    const $item = this.gridsterItem.$item();
    const dx = $item.x - this.startCell.x;
    const dy = $item.y - this.startCell.y;
    const members = new Set<GridsterItemConfig>([$item, ...this.followers.map(follower => follower.item.$item())]);
    const places = this.followers.map(follower => ({ ...follower.item.$item(), x: follower.x + dx, y: follower.y + dy }));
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
      follower.item.$item().x = places[index].x;
      follower.item.$item().y = places[index].y;
    });
    return true;
  }

  /** the others of the group are drawn as far from their places as the dragged item is from its own */
  private drawGroup(): void {
    for (const follower of this.followers) {
      this.gridster.gridRenderer.setCellPosition(
        follower.item.renderer,
        follower.item.el,
        follower.left + this.left - this.groupStart.left,
        follower.top + this.top - this.groupStart.top
      );
    }
  }

  /** the items of the group that the app took away during the drag are not of it anymore */
  private dropGone(): void {
    if (this.followers.length) {
      this.followers = this.followers.filter(follower => this.gridster.grid.includes(follower.item));
    }
  }

  /** the others of the group of the dragged item, by how far each is from it */
  private companions(): { item: GridsterItemConfig; x: number; y: number }[] {
    this.dropGone();
    return this.followers.map(follower => ({
      item: follower.item.item(),
      x: follower.x - this.startCell.x,
      y: follower.y - this.startCell.y
    }));
  }

  /** the end of the drag for the others of the group: at the cells they have, or back where they were */
  private endGroup(keep: boolean, goesOn = false): void {
    this.dropGone();
    for (const follower of this.followers) {
      const item = follower.item;
      if (!goesOn) {
        item.renderer.removeClass(item.el, 'gridster-item-moving');
      }
      if (!keep) {
        item.$item().x = follower.x;
        item.$item().y = follower.y;
      }
      item.setSize();
      if (keep) {
        item.checkItemChanges(item.$item(), item.item());
      }
    }
    if (!goesOn) {
      this.followers = [];
    }
  }

  private stopMoving(): void {
    this.gridsterItem.renderer.removeClass(this.gridsterItem.el, 'gridster-item-moving');
    if (this.setTransition) {
      // the inline transition of the app, if it had one
      if (this.appTransition) {
        this.gridsterItem.renderer.setStyle(this.gridsterItem.el, 'transition', this.appTransition);
      } else {
        this.gridsterItem.renderer.removeStyle(this.gridsterItem.el, 'transition');
      }
      this.setTransition = false;
    }
    this.gridsterItem.isMoving.set(false);
    this.gridster.dragReach = null;
    this.gridster.dragInProgress = false;
    this.gridster.updateGrid();
    this.path = [];
    this.resetLastMouse();
  }

  private releaseMovingItem(): void {
    setTimeout(() => {
      if (this.gridster) {
        this.gridster.movingItem = null;
        this.gridster.insertLine = null;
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

  /** @param goesOn the drag is not over: the item left the grid, and can come back, see moveOutside() */
  cancelDrag = (goesOn = false): void => {
    // a click after it is no drop over the item this drag was over
    this.collision = false;
    this.insert = null;
    this.gridster.insertLine = null;
    this.gridsterItem.$item().x = this.gridsterItem.item().x || 0;
    this.gridsterItem.$item().y = this.gridsterItem.item().y || 0;
    this.positionX = this.positionXBackup = this.gridsterItem.$item().x;
    this.positionY = this.positionYBackup = this.gridsterItem.$item().y;
    this.gridsterItem.setSize();
    // while the item is outside its grid the others of its group wait at their places
    this.endGroup(false, goesOn);
    if (this.push) {
      this.push.restoreItems();
    }
    if (this.swap) {
      this.swap.restoreSwapItem();
    }
    if (goesOn) {
      return;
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
    const target = this.collision;
    if (this.gridster.$options().draggable.dropOverItems && options.draggable?.dropOverItemsCallback && target && target !== true && target.$item()) {
      const $item = this.gridsterItem.$item();
      const layers = [this.gridsterItem.item().layerIndex, target.item().layerIndex];
      options.draggable.dropOverItemsCallback(this.gridsterItem.item(), target.item(), this.gridster);
      if (this.gridsterItem.item().layerIndex !== layers[0] || target.item().layerIndex !== layers[1]) {
        // the callback put the items on other layers: the item goes to the place it was dropped on, if that is free now
        this.gridsterItem.layerChanged();
        target.layerChanged();
        const kept = { x: $item.x, y: $item.y };
        $item.x = this.collisionCell.x;
        $item.y = this.collisionCell.y;
        if (this.gridster.checkCollision($item)) {
          $item.x = kept.x;
          $item.y = kept.y;
        } else {
          // the items pushed to make room at the place it left go back where they can
          this.push?.checkPushBack();
        }
      }
    }
    this.collision = false;
    this.makeInsert();
    this.gridsterItem.setSize();
    this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
    this.endGroup(true);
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
    if (this.gridster.checkGridCollision($item) || !this.placeGroup()) {
      $item.x = this.positionXBackup;
    }
    $item.y = this.positionY;
    if (this.gridster.checkGridCollision($item) || !this.placeGroup()) {
      $item.y = this.positionYBackup;
    }
    this.gridster.gridRenderer.setCellPosition(this.gridsterItem.renderer, this.gridsterItem.el, this.left, this.top);
    this.gridster.dragReach = { x: this.left / this.gridster.curColWidth + $item.cols, y: this.top / this.gridster.curRowHeight + $item.rows };
    const steps = this.path.length;

    if (this.gridster.$options().draggable.insertLine) {
      this.calculateInsert();
    } else if (this.positionXBackup !== $item.x || this.positionYBackup !== $item.y) {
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
      // what the items are moved to for the cells that are asked for is undone when the item does not get them
      const pushed = this.push.snapshot();
      const swapped = this.swap.state();
      const undo = (): void => {
        this.push.restore(pushed);
        this.swap.restoreState(swapped);
      };
      this.push.pushItems(direction, $options.disablePushOnDrag, lastPosition);
      this.swap.swapItems();
      this.collision = this.gridster.checkCollision($item);
      if (this.collision) {
        // the cell the item would take over the other one, see makeDrag()
        this.collisionCell = { x: $item.x, y: $item.y };
        if ($options.draggable.dropOverItems && this.collision !== true && this.collision.$item()) {
          $item.x = this.positionXBackup;
          $item.y = this.positionYBackup;
          this.gridster.movingItem = null;
        } else if (this.moveTowards(this.collisionCell)) {
          this.path.push({
            x: $item.x,
            y: $item.y
          });
        }
        undo();
        if (this.gridster.findItemWithItem($item)) {
          // the cells on the way were free only for what is undone
          $item.x = this.positionXBackup;
          $item.y = this.positionYBackup;
          this.path.length = steps;
        }
      } else {
        this.path.push({
          x: $item.x,
          y: $item.y
        });
      }
      if (!this.placeGroup()) {
        // the item ended on other cells than asked, where the group has no room: back where it had
        $item.x = this.positionXBackup;
        $item.y = this.positionYBackup;
        this.path.length = steps;
        undo();
        this.placeGroup();
      }
      this.push.checkPushBack();
    } else {
      // reset the collision when you drag and drop on an adjacent cell that is not empty
      // and go back to the cell you were in from the beginning,
      // this is to prevent `dropOverItemsCallback'
      this.collision = false;
      this.placeGroup();
    }
    this.drawGroup();
    this.gridster.previewStyle(true);
  }

  /**
   * With Draggable.insertLine no other item moves during the drag. On free cells the item takes them, as
   * in any drag. Over another item the dragged item stays where it last was, and a line on one side of that
   * item shows where the drop puts it, see insertBeside().
   */
  private calculateInsert(): void {
    const $item = this.gridsterItem.$item();
    const cell = { x: $item.x, y: $item.y };
    const over = this.gridster.checkCollision($item);
    this.collision = false;
    this.insert = null;
    if (!over) {
      if (cell.x !== this.positionXBackup || cell.y !== this.positionYBackup) {
        this.path.push(cell);
      }
    } else {
      $item.x = this.positionXBackup;
      $item.y = this.positionYBackup;
      if (over !== true && canBePushed(over)) {
        this.insert = this.insertBeside(over.$item(), cell);
      }
    }
    this.gridster.insertLine = this.insert ? { ...this.insert, cols: $item.cols, rows: $item.rows } : null;
  }

  /**
   * Where the item is inserted over another one: on the side of it the dragged item sticks out the most, which
   * is the side it is dragged in from; with the keyboard, past it in the direction of the step. Above or below
   * it the items there move down, before or after it they move to the end of the row; pushDirections south and
   * east say which of the two the grid has.
   */
  private insertBeside(
    target: { x: number; y: number; cols: number; rows: number },
    cell: { x: number; y: number }
  ): { x: number; y: number; column: boolean } | null {
    const { curColWidth, curRowHeight } = this.gridster;
    const directions = this.gridster.$options().pushDirections;
    const $item = this.gridsterItem.$item();
    let across: number;
    let down: number;
    if (this.keyboard) {
      // a step goes right onto the item: past it, from where the dragged item last was, so the next step goes on
      across = target.x - this.positionXBackup;
      down = target.y - this.positionYBackup;
    } else {
      // how far the middles are apart, for the sizes of the two: 0 right on it, 1 side by side. this.left and
      // this.top are those of the cell the item is in, less the margin, and the middles less half of it
      const middleX = this.left + (this.width + this.margin) / 2;
      const middleY = this.top + (this.height + this.margin) / 2;
      across = (middleX - (target.x + target.cols / 2) * curColWidth) / ((($item.cols + target.cols) * curColWidth) / 2);
      down = (middleY - (target.y + target.rows / 2) * curRowHeight) / ((($item.rows + target.rows) * curRowHeight) / 2);
    }
    let column = Math.abs(across) > Math.abs(down);
    if (column ? !directions.east : !directions.south) {
      if (column ? !directions.south : !directions.east) {
        return null;
      }
      column = !column;
    }
    if (column) {
      const before = across < 0 || (across === 0 && this.positionXBackup < target.x);
      return { x: before ? target.x : target.x + target.cols, y: cell.y, column };
    }
    const above = down < 0 || (down === 0 && this.positionYBackup < target.y);
    return { x: cell.x, y: above ? target.y : target.y + target.rows, column };
  }

  /**
   * The drop of an item on a line, see calculateInsert(): it takes the place under the line, and the items there
   * move down. Where they cannot, the item stays where it was.
   */
  private makeInsert(): void {
    const insert = this.insert;
    this.insert = null;
    this.gridster.insertLine = null;
    if (!insert || !this.push) {
      return;
    }
    const $item = this.gridsterItem.$item();
    const kept = { x: $item.x, y: $item.y };
    if (insert.column ? insert.y === kept.y && insert.x === kept.x + $item.cols : insert.x === kept.x && insert.y === kept.y + $item.rows) {
      // the line is at the end of the item itself: it is before that place already
      return;
    }
    $item.x = insert.x;
    $item.y = insert.y;
    this.push.pushItems('', false, undefined, insert.column ? 'east' : 'south');
    if (this.gridster.checkCollision($item)) {
      $item.x = kept.x;
      $item.y = kept.y;
      this.push.restoreItems();
    }
  }

  /**
   * A move of more than a cell that ends on a place the item cannot take: the item goes as far along the way
   * there as it is free, up to what is in the way, and not back to where it was. With small cells one move of
   * the pointer crosses many of them, and the item would stop that far short of its neighbour (#404).
   * @returns whether the item left its place
   */
  private moveTowards(cell: { x: number; y: number }): boolean {
    const $item = this.gridsterItem.$item();
    const reached = { x: this.positionXBackup, y: this.positionYBackup };
    const x = cell.x - reached.x;
    const y = cell.y - reached.y;
    const steps = Math.max(Math.abs(x), Math.abs(y));
    let moved = false;
    for (let step = 1; step < steps; step++) {
      $item.x = this.positionXBackup + Math.round((x * step) / steps);
      $item.y = this.positionYBackup + Math.round((y * step) / steps);
      if (this.gridster.checkCollision($item)) {
        break;
      }
      reached.x = $item.x;
      reached.y = $item.y;
      moved = true;
    }
    $item.x = reached.x;
    $item.y = reached.y;
    return moved;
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
  }

  get keyboardActive(): boolean {
    return this.keyboard;
  }

  keyboardStart(e: KeyboardEvent): void {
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
    this.gridsterItem.keyboard.announce('grab');
  }

  /**
   * Moves the item by a cell, to the right on the screen for a positive x, also in a right-to-left grid. It
   * moves as under a pointer, from cell to cell inside the grid: over an item it cannot push, the preview stays
   * where it can go, and the next key can reach the free cell past it.
   */
  keyboardStep(x: number, y: number): void {
    const $options = this.gridster.$options();
    const $item = this.gridsterItem.$item();
    if ($options.draggable.axis === 'y') {
      x = 0;
    } else if ($options.draggable.axis === 'x') {
      y = 0;
    }
    if ($options.dirType === DirTypes.RTL) {
      x = -x;
    }
    // as far as a pointer reaches: the grid grows by a cell at its edge along an axis it scrolls, else the
    // item stays in the grid as it is
    const scrolls = GridsterUtils.autoScrollAxes(this.gridster.$options(), this.gridster.minSized);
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
    this.keepAxis();
    this.calculateItemPosition();
    this.gridster.updateGrid();
    this.gridsterItem.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    this.gridsterItem.keyboard.announce('move');
  }

  /**
   * Along one axis (Draggable.axis): the other stays in the cell the drag started from, as a pointer places it
   * there (see dragStart()), also after the cells change size during the drag
   */
  private keepAxis(): void {
    const axis = this.gridster.$options().draggable.axis;
    if (axis === 'y') {
      this.left = this.gridster.positionXToPixels(this.startCell.x);
      this.keyboardCell.x = this.startCell.x;
    } else if (axis === 'x') {
      this.top = this.gridster.positionYToPixels(this.startCell.y);
      this.keyboardCell.y = this.startCell.y;
    }
  }

  private cellLeft(x: number): number {
    return Math.round(this.gridster.positionXToPixels(x));
  }

  private cellTop(y: number): number {
    return Math.round(this.gridster.positionYToPixels(y));
  }

  /** drops the item where it is, or puts it back where it was; no event when the keyboard drag is turned off */
  keyboardStop(e: Event | null, drop: boolean): void {
    if (!this.keyboard || !this.gridster) {
      return;
    }
    this.keyboard = false;
    this.removeDragListeners();
    const done = (): void => {
      this.makeDrag();
      this.gridsterItem.keyboard.announce('drop');
    };
    const undone = (): void => {
      this.cancelDrag();
      this.gridsterItem.keyboard.announce('cancel');
    };
    this.gridster.settle(() => {
      this.stopMoving();
      this.releaseMovingItem();
      if (drop) {
        this.callStop(e, done, undone);
      } else {
        undone();
      }
    });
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
    // one wait at a time: a second press, as of a second finger, takes the place of the first
    this.cancelDelay?.();
    const forget = (): void => {
      if (this.cancelDelay === cancelDrag) {
        this.cancelDelay = null;
      }
    };
    const timeout = setTimeout(() => {
      cancelDrag();
      this.dragStart(e);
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
      forget();
      clearTimeout(timeout);
      cancelOnBlur();
      cancelMouse();
      cancelMouseLeave();
      cancelTouchMove();
      cancelTouchEnd();
      cancelTouchCancel();
      cancelNativeDrag();
    }
    // the item can be taken away while the press waits, see destroy()
    this.cancelDelay = cancelDrag;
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
    const { x: autoScrollsX, y: autoScrollsY } = GridsterUtils.autoScrollAxes(this.gridster.$options(), this.gridster.minSized);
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

  private resetLastMouse(e?: MouseEvent): void {
    this.lastMouse.clientX = e?.clientX ?? 0;
    this.lastMouse.clientY = e?.clientY ?? 0;
  }
}
