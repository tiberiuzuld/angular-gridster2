import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import { GridsterGuest } from './gridsterGuest';
import { GridsterItemConfig } from './gridsterItemConfig';
import { GridsterUtils } from './gridsterUtils';

/**
 * moves an item that starts on a cell of the grid, but is too big to end inside it, back until it fits.
 * A cell outside the grid is left as it is, for the item to be rejected.
 */
function fitInLimit(position: number, size: number, limit: number): number {
  if (position >= 0 && position < limit && position + size > limit) {
    return Math.max(limit - size, 0);
  }
  return position;
}

/**
 * one axis of the item selected by dragging from the pressed cell to the cell under the pointer.
 * The item starts as the smallest allowed one on the pressed cell, moved back only if it would end outside the grid,
 * and it grows from there to the cell under the pointer, up to the biggest item allowed for an empty cell drag.
 */
function getDragRange(pressed: number, pointer: number, minSize: number, maxSize: number, limit: number): { start: number; size: number } {
  const min = Math.max(minSize, 1);
  const max = Math.max(maxSize, min);
  let start = fitInLimit(pressed, min, limit);
  let end = start + min - 1;
  if (pointer > end) {
    end = Math.min(pointer, start + max - 1);
  } else if (pointer < start) {
    start = Math.max(pointer, end - max + 1);
  }
  return { start, size: end - start + 1 };
}

export class GridsterEmptyCell {
  initialItem: GridsterItemConfig | null;
  removeEmptyCellClickListenerFn: (() => void) | null;
  removeEmptyCellTouchendListenerFn: (() => void) | null;
  removeEmptyCellContextMenuListenerFn: (() => void) | null;
  removeEmptyCellDropListenerFn: (() => void) | null;
  removeEmptyCellMousedownListenerFn: (() => void) | null;
  removeEmptyCellTouchstartListenerFn: (() => void) | null;
  removeWindowMousemoveListenerFn: () => void;
  removeWindowTouchmoveListenerFn: () => void;
  removeWindowMouseupListenerFn: () => void;
  removeWindowTouchendListenerFn: () => void;
  removeWindowTouchcancelListenerFn: (() => void) | null = null;
  removeWindowBlurListenerFn: () => void;
  /** the touch that drags, by its identifier: null for a mouse drag */
  private dragTouchId: number | null = null;
  removeEmptyCellDragoverListenerFn: (() => void) | null;
  removeDocumentDragendListenerFn: (() => void) | null;
  /** the listeners of the hover on empty cells, see enableEmptyCellHover */
  private hoverListeners: (() => void)[] = [];
  /** the scroll listener, and the root it was added in: the shadow roots around the grid are known once it is attached */
  private hoverScroll: { root: Node; remove: () => void } | null = null;
  /** where the mouse is over the grid, while it hovers it with no button pressed */
  private hoverPointer: Pick<MouseEvent, 'clientX' | 'clientY'> | null = null;
  /** the free cells shown under the mouse */
  hoverItem: GridsterItemConfig | null = null;

  /** the new item dragged over the grid, which pushes the items there, see pushItemsOnDrop */
  private dropGuest: GridsterGuest | null = null;

  constructor(private gridster: Gridster) {}

  destroy(): void {
    this.leaveDrop();
    this.removeHoverListeners();
    this.removeWindowListeners();
    if (this.gridster.previewStyle) {
      this.gridster.previewStyle();
    }
    this.gridster.movingItem = null;
    this.initialItem = this.gridster = null!;
    if (this.removeDocumentDragendListenerFn) {
      this.removeDocumentDragendListenerFn();
      this.removeDocumentDragendListenerFn = null;
    }
  }

  updateOptions(): void {
    const options = this.gridster.options();
    const $options = this.gridster.$options();
    // no mouse and no document to listen to in server rendering
    if ($options.enableEmptyCellHover && !this.hoverListeners.length && this.gridster.isBrowser) {
      const { el, renderer } = this.gridster;
      this.gridster.zone.runOutsideAngular(() => {
        this.hoverListeners = [
          renderer.listen(el, 'pointermove', this.emptyCellHoverMove),
          renderer.listen(el, 'pointerleave', this.emptyCellHoverLeave),
          renderer.listen(el, 'pointerdown', this.emptyCellHoverDown),
          // a drag from another place on the page sends no pointer events while it is over the grid
          renderer.listen(el, 'dragenter', this.emptyCellHoverLeave),
          // into an item: an iframe in it, or content that stops the pointermove, does not tell the grid
          renderer.listen(el, 'pointerover', this.emptyCellHoverOver)
        ];
      });
    } else if (!$options.enableEmptyCellHover && this.hoverListeners.length) {
      this.removeHoverListeners();
    }
    if ($options.enableEmptyCellClick && !this.removeEmptyCellClickListenerFn && options.emptyCellClickCallback) {
      this.removeEmptyCellClickListenerFn = this.gridster.renderer.listen(this.gridster.el, 'click', this.emptyCellClickCb);
      this.removeEmptyCellTouchendListenerFn = this.gridster.renderer.listen(this.gridster.el, 'touchend', this.emptyCellClickCb);
    } else if (!$options.enableEmptyCellClick && this.removeEmptyCellClickListenerFn && this.removeEmptyCellTouchendListenerFn) {
      this.removeEmptyCellClickListenerFn();
      this.removeEmptyCellTouchendListenerFn();
      this.removeEmptyCellClickListenerFn = null;
      this.removeEmptyCellTouchendListenerFn = null;
    }
    if ($options.enableEmptyCellContextMenu && !this.removeEmptyCellContextMenuListenerFn && options.emptyCellContextMenuCallback) {
      this.removeEmptyCellContextMenuListenerFn = this.gridster.renderer.listen(this.gridster.el, 'contextmenu', this.emptyCellContextMenuCb);
    } else if (!$options.enableEmptyCellContextMenu && this.removeEmptyCellContextMenuListenerFn) {
      this.removeEmptyCellContextMenuListenerFn();
      this.removeEmptyCellContextMenuListenerFn = null;
    }
    if ($options.enableEmptyCellDrop && !this.removeEmptyCellDropListenerFn && options.emptyCellDropCallback) {
      this.removeEmptyCellDropListenerFn = this.gridster.renderer.listen(this.gridster.el, 'drop', this.emptyCellDragDrop);
      this.gridster.zone.runOutsideAngular(() => {
        const over = this.gridster.renderer.listen(this.gridster.el, 'dragover', this.emptyCellDragOver);
        const leave = this.gridster.renderer.listen(this.gridster.el, 'dragleave', this.emptyCellDragLeave);
        this.removeEmptyCellDragoverListenerFn = () => {
          over();
          leave();
        };
      });
      this.removeDocumentDragendListenerFn = this.gridster.renderer.listen('document', 'dragend', () => {
        this.leaveDrop();
        this.gridster.movingItem = null;
        this.gridster.previewStyle();
      });
    } else if (
      !$options.enableEmptyCellDrop &&
      this.removeEmptyCellDropListenerFn &&
      this.removeEmptyCellDragoverListenerFn &&
      this.removeDocumentDragendListenerFn
    ) {
      this.leaveDrop();
      this.removeEmptyCellDropListenerFn();
      this.removeEmptyCellDragoverListenerFn();
      this.removeDocumentDragendListenerFn();
      this.removeEmptyCellDragoverListenerFn = null;
      this.removeEmptyCellDropListenerFn = null;
      this.removeDocumentDragendListenerFn = null;
    }
    if ($options.enableEmptyCellDrag && !this.removeEmptyCellMousedownListenerFn && options.emptyCellDragCallback) {
      this.removeEmptyCellMousedownListenerFn = this.gridster.renderer.listen(this.gridster.el, 'mousedown', this.emptyCellMouseDown);
      // not passive: a drag from an empty cell cancels the scroll the touch would start
      this.removeEmptyCellTouchstartListenerFn = this.gridster.renderer.listen(this.gridster.el, 'touchstart', this.emptyCellMouseDown, {
        passive: false
      });
    } else if (!$options.enableEmptyCellDrag && this.removeEmptyCellMousedownListenerFn && this.removeEmptyCellTouchstartListenerFn) {
      this.removeEmptyCellMousedownListenerFn();
      this.removeEmptyCellTouchstartListenerFn();
      this.removeEmptyCellMousedownListenerFn = null;
      this.removeEmptyCellTouchstartListenerFn = null;
    }
  }

  private removeHoverListeners(): void {
    this.hoverListeners.forEach(remove => remove());
    this.hoverListeners = [];
    this.hoverScroll?.remove();
    this.hoverScroll = null;
    this.hoverPointer = null;
    this.refreshHover();
  }

  /** a mouse over the grid with no button pressed: touch and pen have no hover */
  emptyCellHoverMove = (e: PointerEvent): void => {
    const root = this.gridster.el.getRootNode();
    if (this.hoverScroll?.root !== root) {
      // the grid, the page or a container around it scrolls the cells under a mouse that stays still
      this.hoverScroll?.remove();
      this.hoverScroll = { root, remove: GridsterUtils.listenToScroll(this.gridster.el, () => this.refreshHover()) };
    }
    // a move in an item: no hover there, also not under an item of another layer
    const inItem = this.gridster.grid.some(item => item.el.contains(e.target as Node));
    this.hoverPointer = e.pointerType === 'mouse' && !e.buttons && !inItem ? { clientX: e.clientX, clientY: e.clientY } : null;
    this.refreshHover();
  };

  emptyCellHoverOver = (e: PointerEvent): void => {
    const target = e.target as Node;
    if (this.gridster.grid.some(item => item.el.contains(target))) {
      this.emptyCellHoverLeave();
    }
  };

  /** a press hides the hover, but not on the content of the app in it, which can take the click */
  emptyCellHoverDown = (e: PointerEvent): void => {
    if (!this.gridster.isInEmptyCellHover(e.target as Node)) {
      this.emptyCellHoverLeave();
    }
  };

  emptyCellHoverLeave = (): void => {
    this.hoverPointer = null;
    this.refreshHover();
  };

  /**
   * Shows the free cells an item added there would take, under the mouse: also after a layout or a scroll
   * under a mouse that stays where it is. Not during a drag or a resize, in the mobile layout, or over an item.
   */
  refreshHover(restyle = false): void {
    const gridster = this.gridster;
    if (!gridster) {
      return;
    }
    const pointer = this.hoverPointer;
    let item: GridsterItemConfig | null = null;
    const busy = gridster.movingItem || gridster.dragInProgress || gridster.dropPending;
    if (pointer && gridster.$options().enableEmptyCellHover && !gridster.mobile && !busy && !this.isScrollbarEvent(pointer as MouseEvent)) {
      const candidate = this.itemAtCell(this.getCellAt(pointer));
      // free cells of the grid as it is: past its rows or columns the box would add to what it scrolls
      const inside = candidate.x + candidate.cols <= gridster.columns && candidate.y + candidate.rows <= gridster.rows;
      // not checkCollision: the app's itemValidateCallback is for a place an item goes to, not for each move of
      // the mouse. Free on every layer: the hover is not drawn under an item of another layer
      const taken = gridster.grid.some(other => {
        const o = other.$item();
        return o.x < candidate.x + candidate.cols && candidate.x < o.x + o.cols && o.y < candidate.y + candidate.rows && candidate.y < o.y + o.rows;
      });
      item = inside && !taken && !gridster.checkGridCollision(candidate) ? candidate : null;
    }
    const shown = this.hoverItem;
    const same =
      item === shown || (item && shown && item.x === shown.x && item.y === shown.y && item.cols === shown.cols && item.rows === shown.rows);
    // a layout can change the size of the cells: it styles the same cells again
    if (same && !restyle) {
      return;
    }
    this.hoverItem = item;
    gridster.emptyCellHoverStyle(item);
  }

  emptyCellClickCb = (e: MouseEvent): void => {
    if (
      !this.gridster ||
      this.gridster.movingItem ||
      GridsterUtils.checkContentClassForEmptyCellClickEvent(this.gridster, e) ||
      this.isScrollbarEvent(e)
    ) {
      return;
    }
    const item = this.getValidItemFromEvent(e);
    if (!item) {
      return;
    }
    const options = this.gridster.options();
    if (options.emptyCellClickCallback) {
      options.emptyCellClickCallback(e, item);
    }
    this.gridster.cdRef.markForCheck();
  };

  emptyCellContextMenuCb = (e: MouseEvent): void => {
    if (
      this.gridster.movingItem ||
      this.gridster.isInEmptyCellHover(e.target as Node) ||
      GridsterUtils.checkContentClassForEmptyCellClickEvent(this.gridster, e) ||
      this.isScrollbarEvent(e)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const item = this.getValidItemFromEvent(e);
    if (!item) {
      return;
    }
    const options = this.gridster.options();
    if (options.emptyCellContextMenuCallback) {
      options.emptyCellContextMenuCallback(e, item);
    }
    this.gridster.cdRef.markForCheck();
  };

  /**
   * A drag from outside the page sends no dragend to it: the preview goes when the drag leaves the grid, and
   * after the drop.
   */
  emptyCellDragLeave = (e: DragEvent): void => {
    const to = e.relatedTarget;
    if (to instanceof Node && this.gridster.el.contains(to)) {
      return;
    }
    if (!to) {
      // Safari gives no element the drag goes to: still in the grid while the point is in it
      // the part of the grid in the window: a drag out of the window leaves at its edge
      const rect = this.gridster.el.getBoundingClientRect();
      const view = this.gridster.el.ownerDocument.documentElement;
      const left = Math.max(rect.left, 0);
      const top = Math.max(rect.top, 0);
      const right = Math.min(rect.right, view.clientWidth || rect.right);
      const bottom = Math.min(rect.bottom, view.clientHeight || rect.bottom);
      if (e.clientX > left && e.clientX < right && e.clientY > top && e.clientY < bottom) {
        return;
      }
    }
    this.leaveDrop();
    this.gridster.movingItem = null;
    this.gridster.previewStyle();
  };

  /** whether the items of the grid make room for a new item dragged over it, see pushItemsOnDrop */
  private pushesOnDrop(): boolean {
    const $options = this.gridster.$options();
    return $options.pushItemsOnDrop && $options.pushItems && !this.gridster.mobile;
  }

  /**
   * A new item dragged over the grid, with pushItemsOnDrop: it takes the cells under the pointer, and the items
   * there move out of its way as for the drag of one of them.
   * @returns the item, where it has a place
   */
  private dragOverPushing(e: DragEvent): GridsterItemConfig | undefined {
    const item = this.itemAtCell(this.getCellFromEvent(e));
    if (!this.dropGuest) {
      this.dropGuest = new GridsterGuest(this.gridster, { ...item });
    }
    this.dropGuest.moveTo(item, e);
    return this.dropGuest.placed ? this.dropGuest.item : undefined;
  }

  /** the new item is not over the grid anymore: the items it pushed go back */
  private leaveDrop(): void {
    this.dropGuest?.leave();
    this.dropGuest = null;
  }

  emptyCellDragDrop = (e: DragEvent): void => {
    if (this.dropGuest || this.pushesOnDrop()) {
      this.dragOverPushing(e);
      const ended = this.dropGuest!.end();
      this.dropGuest = null;
      if (ended.place && this.gridster.options().emptyCellDropCallback) {
        // the items it pushed stay where they are: the app adds the item at its place
        ended.keep();
        this.gridster.options().emptyCellDropCallback!(e, ended.place);
      } else {
        ended.undo();
      }
      this.gridster.cdRef.markForCheck();
      return;
    }
    const item = this.getValidItemFromEvent(e);
    this.gridster.movingItem = null;
    this.gridster.previewStyle();
    if (!item) {
      return;
    }
    const options = this.gridster.options();
    if (options.emptyCellDropCallback) {
      options.emptyCellDropCallback(e, item);
    }
    this.gridster.cdRef.markForCheck();
  };

  emptyCellDragOver = (e: DragEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (this.pushesOnDrop()) {
      // the preview is the guest's own
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = this.dragOverPushing(e) ? 'move' : 'none';
      } else {
        this.dragOverPushing(e);
      }
      return;
    }
    this.leaveDrop();
    const item = this.getValidItemFromEvent(e);
    if (item) {
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
      this.gridster.movingItem = item;
    } else {
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'none';
      }
      this.gridster.movingItem = null;
    }
    this.gridster.previewStyle();
  };

  emptyCellMouseDown = (e: MouseEvent): void => {
    if (this.gridster.isInEmptyCellHover(e.target as Node)) {
      // the content of the app in the hover takes its own press
      return;
    }
    if (this.removeWindowTouchcancelListenerFn && this.dragTouchId !== null) {
      // a touch drag goes on: another finger, or a mouse press, does not start another one. Unless its finger
      // is not on the screen anymore: its end did not reach the window, and this touch starts a new drag
      const touches = Array.from((e as unknown as TouchEvent).touches ?? []);
      if (!('touches' in e) || touches.some(t => t.identifier === this.dragTouchId)) {
        return;
      }
    }
    const pressedTouch = (e as unknown as TouchEvent).changedTouches?.[0];
    if ('touches' in e && pressedTouch) {
      // the finger that touched now, not one already on the screen
      Object.assign(e, { clientX: pressedTouch.clientX, clientY: pressedTouch.clientY });
    }
    if (GridsterUtils.checkContentClassForEmptyCellClickEvent(this.gridster, e) || this.isScrollbarEvent(e)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    // the preview is the item a release right away creates, so it is calculated like the rest of the drag
    const pressed = this.getCellFromEvent(e);
    const item = this.getValidItemFromEvent(e, { ...pressed, cols: 1, rows: 1 });
    const leftMouseButtonCode = 1;
    if (!item || (e.buttons !== leftMouseButtonCode && !('touches' in e))) {
      return;
    }
    // a press that starts a drag replaces one whose end the window did not get, outside it or over a frame
    this.emptyCellDragCancel();
    // the drag starts from the pressed cell, even when the previewed item was moved back to fit in the grid
    this.initialItem = { ...item, ...pressed };
    this.gridster.movingItem = item;
    this.gridster.previewStyle();
    this.gridster.zone.runOutsideAngular(() => {
      this.removeWindowMousemoveListenerFn = this.gridster.renderer.listen('window', 'mousemove', this.emptyCellMouseMove);
      this.removeWindowTouchmoveListenerFn = this.gridster.renderer.listen('window', 'touchmove', this.emptyCellMouseMove, { passive: false });
    });
    this.removeWindowMouseupListenerFn = this.gridster.renderer.listen('window', 'mouseup', this.emptyCellMouseUp);
    this.removeWindowTouchendListenerFn = this.gridster.renderer.listen('window', 'touchend', this.emptyCellTouchEnd);
    // the browser can cancel a touch: the drag ends without creating an item, and the touchmove listener,
    // which cancels scrolling, is removed
    this.removeWindowTouchcancelListenerFn = this.gridster.renderer.listen('window', 'touchcancel', this.emptyCellTouchCancel);
    // a release outside the browser window is not sent to the page
    this.removeWindowBlurListenerFn = this.gridster.renderer.listen('window', 'blur', this.emptyCellDragCancel);
    this.dragTouchId = 'touches' in e ? (pressedTouch?.identifier ?? 0) : null;
  };

  /**
   * The touch that drags, among the touches of a touch event, with its position set on the event as for a
   * mouse event: other fingers do not move or end the drag. Null when the event is not about it.
   */
  private dragTouch(e: TouchEvent, list: TouchList): TouchEvent | null {
    const touch = Array.from(list ?? []).find(t => t.identifier === this.dragTouchId);
    if (!touch) {
      return null;
    }
    Object.assign(e, { clientX: touch.clientX, clientY: touch.clientY });
    return e;
  }

  emptyCellTouchEnd = (e: TouchEvent): void => {
    if (this.dragTouch(e, e.changedTouches)) {
      this.emptyCellMouseUp(e as unknown as MouseEvent);
    }
  };

  emptyCellTouchCancel = (e: TouchEvent): void => {
    if (this.dragTouch(e, e.changedTouches)) {
      this.emptyCellDragCancel();
    }
  };

  /** whether the event comes from what started the drag: a touch drag ignores the mouse, and a mouse drag touches */
  private fromDragPointer(e: MouseEvent): boolean {
    return 'touches' in e === (this.dragTouchId !== null);
  }

  emptyCellMouseMove = (e: MouseEvent): void => {
    if (!this.fromDragPointer(e) || ('touches' in e && !this.dragTouch(e as unknown as TouchEvent, (e as unknown as TouchEvent).touches))) {
      return;
    }
    // a touchmove that belongs to a scroll already in progress cannot be cancelled; trying only logs a browser warning
    if (e.cancelable) {
      e.preventDefault();
    }
    e.stopPropagation();
    const item = this.getValidItemFromEvent(e, this.initialItem);
    if (!item) {
      return;
    }

    this.gridster.movingItem = item;
    this.gridster.previewStyle();
  };

  private removeWindowListeners(): void {
    if (!this.removeWindowTouchcancelListenerFn) {
      return;
    }
    this.removeWindowMousemoveListenerFn();
    this.removeWindowTouchmoveListenerFn();
    this.removeWindowMouseupListenerFn();
    this.removeWindowTouchendListenerFn();
    this.removeWindowBlurListenerFn();
    this.removeWindowTouchcancelListenerFn();
    this.removeWindowTouchcancelListenerFn = null;
    this.dragTouchId = null;
  }

  emptyCellDragCancel = (): void => {
    if (!this.removeWindowTouchcancelListenerFn) {
      return;
    }
    this.removeWindowListeners();
    this.initialItem = null;
    this.gridster.movingItem = null;
    this.gridster.previewStyle();
    this.gridster.cdRef.markForCheck();
  };

  emptyCellMouseUp = (e: MouseEvent): void => {
    if (this.removeWindowTouchcancelListenerFn && !this.fromDragPointer(e)) {
      return;
    }
    this.removeWindowListeners();
    const item = this.getValidItemFromEvent(e, this.initialItem);
    if (item) {
      this.gridster.movingItem = item;
    }
    const options = this.gridster.options();
    if (options.emptyCellDragCallback && this.gridster.movingItem) {
      options.emptyCellDragCallback(e, this.gridster.movingItem);
    }
    setTimeout(() => {
      this.initialItem = null;
      if (this.gridster) {
        this.gridster.movingItem = null;
        this.gridster.previewStyle();
      }
    });
    this.gridster.cdRef.markForCheck();
  };

  getPixelsX(e: MouseEvent, rect: ClientRect): number {
    const el = this.gridster.el;
    const scale = this.gridster.options().scale || 1;
    if (this.gridster.$options().dirType === DirTypes.RTL) {
      // in RTL the first column is on the right, so the distance is measured from the right edge of the padding box:
      // the right border is skipped (the vertical scrollbar is on the left, as part of clientLeft)
      // and the scrolled distance is added, scrollLeft being 0 at the right-most position and negative from there on
      const rightBorder = el.offsetWidth - el.clientLeft - el.clientWidth;
      return (rect.right - e.clientX) / scale - rightBorder + Math.abs(el.scrollLeft) - this.getRightMargin();
    }
    return (e.clientX - rect.left) / scale - el.clientLeft + el.scrollLeft - this.gridster.gridRenderer.getLeftMargin();
  }

  getPixelsY(e: MouseEvent, rect: ClientRect): number {
    const el = this.gridster.el;
    const scale = this.gridster.options().scale || 1;
    return (e.clientY - rect.top) / scale - el.clientTop + el.scrollTop - this.gridster.gridRenderer.getTopMargin();
  }

  getValidItemFromEvent(e: MouseEvent, oldItem?: GridsterItemConfig | null): GridsterItemConfig | undefined {
    const cell = this.getCellFromEvent(e);
    const $options = this.gridster.$options();
    let item: GridsterItemConfig;
    if (oldItem) {
      const horizontal = getDragRange(oldItem.x, cell.x, $options.minItemCols, $options.emptyCellDragMaxCols, $options.maxCols);
      const vertical = getDragRange(oldItem.y, cell.y, $options.minItemRows, $options.emptyCellDragMaxRows, $options.maxRows);
      item = { x: horizontal.start, y: vertical.start, cols: horizontal.size, rows: vertical.size };
    } else {
      item = this.itemAtCell(cell);
    }
    if (!$options.enableOccupiedCellDrop && this.gridster.checkCollision(item)) {
      return;
    }
    return item;
  }

  /** the cell under the pointer, which can be outside the grid */
  private getCellFromEvent(e: MouseEvent): { x: number; y: number } {
    e.preventDefault();
    e.stopPropagation();
    GridsterUtils.checkTouchEvent(e);
    return this.getCellAt(e);
  }

  private getCellAt(pointer: Pick<MouseEvent, 'clientX' | 'clientY'>): { x: number; y: number } {
    const rect = this.gridster.el.getBoundingClientRect();
    return {
      x: this.gridster.pixelsToPositionX(this.getPixelsX(pointer as MouseEvent, rect), Math.floor, true),
      y: this.gridster.pixelsToPositionY(this.getPixelsY(pointer as MouseEvent, rect), Math.floor, true)
    };
  }

  /** the item of the default size that starts on a cell, moved back to end inside the grid */
  private itemAtCell(cell: { x: number; y: number }): GridsterItemConfig {
    const $options = this.gridster.$options();
    const cols = Math.max($options.defaultItemCols, $options.minItemCols);
    const rows = Math.max($options.defaultItemRows, $options.minItemRows);
    return {
      x: fitInLimit(cell.x, cols, $options.maxCols),
      y: fitInLimit(cell.y, rows, $options.maxRows),
      cols,
      rows
    };
  }

  private getRightMargin(): number {
    const $options = this.gridster.$options();
    if (!$options.outerMargin) {
      return 0;
    }
    return $options.outerMarginRight !== null ? $options.outerMarginRight : $options.margin;
  }

  /**
   * a press on the scrollbars of the grid scrolls it, the pointer is not over a cell.
   * The pointer and the rect are in screen pixels, the sizes of the element are in layout pixels,
   * which are not the same when the grid or a parent of it is scaled.
   */
  private isScrollbarEvent(e: MouseEvent): boolean {
    if (e.clientX === undefined || e.clientY === undefined) {
      return false;
    }
    const el = this.gridster.el;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / (rect.width / el.offsetWidth || 1);
    const y = (e.clientY - rect.top) / (rect.height / el.offsetHeight || 1);
    const style = getComputedStyle(el);
    const borderLeft = parseFloat(style.borderLeftWidth) || 0;
    const borderRight = parseFloat(style.borderRightWidth) || 0;
    const borderTop = parseFloat(style.borderTopWidth) || 0;
    const borderBottom = parseFloat(style.borderBottomWidth) || 0;
    // what is left of the element after the borders and the space of the cells is the scrollbar
    if (el.offsetWidth - el.clientWidth - borderLeft - borderRight >= 1) {
      // clientLeft is the left border and the vertical scrollbar, when that is on the left as in RTL
      const onScrollbar =
        el.clientLeft - borderLeft >= 1
          ? x >= borderLeft && x < el.clientLeft
          : x >= el.clientLeft + el.clientWidth && x < el.offsetWidth - borderRight;
      if (onScrollbar) {
        return true;
      }
    }
    if (el.offsetHeight - el.clientHeight - borderTop - borderBottom >= 1) {
      return y >= el.clientTop + el.clientHeight && y < el.offsetHeight - borderBottom;
    }
    return false;
  }
}
