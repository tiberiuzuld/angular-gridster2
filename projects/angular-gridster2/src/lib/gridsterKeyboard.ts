import type { Gridster } from './gridster';
import type { KeyboardAction } from './gridsterConfig';
import type { GridsterItem } from './gridsterItem';

/** an item that is moved or resized with the keyboard, see GridsterDraggable and GridsterResizable */
export interface KeyboardInteraction {
  /** a move or resize with the keyboard is in progress */
  readonly keyboardActive: boolean;
  keyboardStart(e: KeyboardEvent): void;
  /** one cell, to the right on the screen for a positive x, also in a right-to-left grid */
  keyboardStep(x: number, y: number): void;
  /** keeps the change, or undoes it; no event when the keyboard is turned off during it */
  keyboardStop(e: Event | null, keep: boolean): void;
}

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function cells(count: number, name: string): string {
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}

function defaultAnnouncement(action: KeyboardAction, place: { x: number; y: number; cols: number; rows: number }): string {
  const cell = `column ${place.x + 1}, row ${place.y + 1}`;
  const size = `${cells(place.cols, 'column')} by ${cells(place.rows, 'row')}`;
  switch (action) {
    case 'grab':
      return `Grabbed at ${cell}. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.`;
    case 'move':
      return `Moved to ${cell}.`;
    case 'drop':
      return `Dropped at ${cell}.`;
    case 'cancel':
      return `Move cancelled, back at ${cell}.`;
    case 'resizeStart':
      return `Resizing, ${size}. Use the arrow keys to resize, Space or Enter to finish, Escape to cancel.`;
    case 'resize':
      return `${size}.`;
    case 'resizeEnd':
      return `Resized to ${size}.`;
    default:
      return `Resize cancelled, back to ${size}.`;
  }
}

/**
 * The keys of an item: Space or Enter grabs the focused item and drops it, Shift with Space or Enter resizes
 * it, the arrow keys move or resize it by a cell, Escape undoes it. Keys pressed in the content of the item
 * are its own.
 */
export class GridsterItemKeyboard {
  /** listens to the keys of the item, while it can be moved or resized with them */
  private keydown: (() => void) | null = null;
  /** the tabindex the item got from here, and not from the app */
  private ownTabindex = false;
  /** the item takes the focus for its keys */
  private focusable = false;

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster
  ) {}

  canDrag(): boolean {
    return !!this.gridster.$options().draggable.keyboard && this.gridsterItem.canBeDragged();
  }

  canResize(): boolean {
    if (!this.gridster.$options().resizable.keyboard || !this.gridsterItem.canBeResized()) {
      return false;
    }
    const axes = this.gridsterItem.resize.keyboardAxes();
    return axes.x || axes.y;
  }

  /** an item that can be moved, resized or selected with the keyboard can be focused, and listens to its keys */
  toggle(): void {
    const { drag, resize, el, renderer } = this.gridsterItem;
    if (drag.keyboardActive && !this.canDrag()) {
      drag.keyboardStop(null, false);
    }
    if (resize.keyboardActive && !this.canResize()) {
      resize.keyboardStop(null, false);
    }
    const move = this.canDrag() || this.canResize();
    // the keys of the selection are the grid's, see GridsterSelection: the item only has to take the focus
    const enable = move || this.gridster.$options().selectable.enabled;
    if (move && !this.keydown) {
      this.keydown = renderer.listen(el, 'keydown', this.onKeydown);
    } else if (!move && this.keydown) {
      this.keydown();
      this.keydown = null;
    }
    if (enable && !this.focusable) {
      this.focusable = true;
      if (!el.hasAttribute('tabindex')) {
        renderer.setAttribute(el, 'tabindex', '0');
        this.ownTabindex = true;
      }
    } else if (!enable && this.focusable) {
      this.destroy();
    }
  }

  destroy(): void {
    this.keydown?.();
    this.keydown = null;
    this.focusable = false;
    if (this.ownTabindex) {
      this.gridsterItem.renderer.removeAttribute(this.gridsterItem.el, 'tabindex');
      this.ownTabindex = false;
    }
  }

  onKeydown = (e: KeyboardEvent): void => {
    if (e.target !== this.gridsterItem.el || e.altKey || e.ctrlKey || e.metaKey) {
      return;
    }
    const key = e.key;
    const active: KeyboardInteraction | null = this.gridsterItem.drag.keyboardActive
      ? this.gridsterItem.drag
      : this.gridsterItem.resize.keyboardActive
        ? this.gridsterItem.resize
        : null;
    if (!active) {
      if ((key !== ' ' && key !== 'Enter') || e.repeat || this.gridster.dragInProgress || this.gridster.dropPending) {
        return;
      }
      const start = e.shiftKey ? (this.canResize() ? this.gridsterItem.resize : null) : this.canDrag() ? this.gridsterItem.drag : null;
      if (!start) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      start.keyboardStart(e);
      return;
    }
    if (key === ' ' || key === 'Enter' || key === 'Escape') {
      if (!e.repeat) {
        active.keyboardStop(e, key !== 'Escape');
      }
    } else if (STEPS[key]) {
      active.keyboardStep(STEPS[key][0], STEPS[key][1]);
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  /** tells a screen reader where the item is, and how large */
  announce(action: KeyboardAction): void {
    const $item = this.gridsterItem.$item();
    const place = { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows };
    const message = this.gridster.$options().keyboardAnnouncement;
    this.gridster.announcement.set(message ? message(action, this.gridsterItem.item(), place) : defaultAnnouncement(action, place));
  }
}
