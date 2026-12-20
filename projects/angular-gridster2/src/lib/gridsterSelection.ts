import type { Gridster } from './gridster';
import type { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig } from './gridsterItemConfig';

/** how far a finger can move between its press and its release and still select: further is a scroll or a drag */
const TAP_DISTANCE = 10;

/**
 * The selected items of a grid, see Selectable: a press on an item selects it, with Ctrl or Cmd it adds the item
 * or takes it out, with Shift it selects the items from the last one pressed up to it, in the order of the
 * grid. A press on the grid itself selects none. Space or Enter on a focused item do the same as a press on it,
 * Escape selects none, Ctrl or Cmd with A selects all.
 */
export class GridsterSelection {
  private selected: GridsterItem[] = [];
  /** the item a press with Shift selects from */
  private anchor: GridsterItem | null = null;
  private listeners: (() => void)[] = [];
  /** a finger or a pen that is down: it selects when it goes up where it went down */
  private touch: { id: number; x: number; y: number } | null = null;

  constructor(private gridster: Gridster) {}

  /** listens to the presses in the grid while its items can be selected */
  updateOptions(): void {
    const enabled = this.gridster.$options().selectable.enabled && this.gridster.isBrowser;
    if (enabled && !this.listeners.length) {
      const { renderer, el } = this.gridster;
      // pointer events: a drag stops the mousedown it starts from, and cancels the mouse events after a touch
      this.listeners = [
        renderer.listen(el, 'pointerdown', this.onPointerDown),
        renderer.listen(el, 'pointerup', this.onPointerUp),
        renderer.listen(el, 'pointercancel', this.onPointerCancel),
        // before the keys of the item itself, which grab or resize it with the same keys, and stop them there
        renderer.listen(el, 'keydown', this.onKeyDown, { capture: true })
      ];
    } else if (!enabled && this.listeners.length) {
      this.stopListening();
      this.set([]);
    } else if (enabled && !this.gridster.$options().selectable.multiple && this.selected.length > 1) {
      this.set([this.selected[this.selected.length - 1]]);
    }
  }

  destroy(): void {
    this.stopListening();
    this.selected = [];
    this.anchor = null;
  }

  private stopListening(): void {
    this.listeners.forEach(remove => remove());
    this.listeners = [];
    this.touch = null;
  }

  /** the selected items, in the order they were selected */
  items(): GridsterItemConfig[] {
    return this.selected.map(item => item.item());
  }

  /** selects these items of the grid and no other; only the last one in a grid that selects one at a time */
  select(items: GridsterItemConfig[]): void {
    let components = items.map(item => this.gridster.getItemComponent(item)).filter((item): item is GridsterItem => !!item);
    components = [...new Set(components)];
    if (!this.gridster.$options().selectable.multiple) {
      components = components.slice(-1);
    }
    this.anchor = components[components.length - 1] ?? null;
    this.set(components);
  }

  /** an item taken out of the grid is not selected anymore */
  remove(item: GridsterItem): void {
    if (this.anchor === item) {
      this.anchor = null;
    }
    if (!this.selected.includes(item)) {
      return;
    }
    if (!this.gridster.el.isConnected) {
      // the grid goes away with its items: no change to tell the app for each of them
      item.isSelected.set(false);
      this.selected = this.selected.filter(selected => selected !== item);
      return;
    }
    this.set(this.selected.filter(selected => selected !== item));
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button || e.isPrimary === false) {
      return;
    }
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    this.press(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const touch = this.touch;
    if (!touch || touch.id !== e.pointerId) {
      return;
    }
    this.touch = null;
    if (Math.abs(e.clientX - touch.x) < TAP_DISTANCE && Math.abs(e.clientY - touch.y) < TAP_DISTANCE) {
      this.press(e);
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.touch?.id === e.pointerId) {
      // the touch became a scroll
      this.touch = null;
    }
  };

  private press(e: PointerEvent): void {
    const target = this.pressed(e);
    if (target === null) {
      return;
    }
    const toggle = e.ctrlKey || e.metaKey;
    if (target === 'grid') {
      // the grid itself: with a modifier the selection is being added to, and stays
      if (!toggle && !e.shiftKey) {
        this.anchor = null;
        this.set([]);
      }
      return;
    }
    this.choose(target, toggle, e.shiftKey);
  }

  /**
   * The keys of a focused item, and not those of its content: Space or Enter select it as a press does, with
   * the same modifiers; Escape selects none; Ctrl or Cmd with A selects all. Not during a drag or a resize with
   * the keyboard, which has the same keys.
   */
  private onKeyDown = (e: KeyboardEvent): void => {
    const item = this.gridster.grid.find(component => component.el === e.target);
    if (!item || e.altKey || this.gridster.dragInProgress || this.gridster.dropPending) {
      return;
    }
    const modifier = e.ctrlKey || e.metaKey;
    const multiple = this.gridster.$options().selectable.multiple;
    if (e.key === ' ' || e.key === 'Enter') {
      if (!e.repeat) {
        // Shift with these keys resizes an item that the keyboard can resize: it is selected as by a press on it
        this.choose(item, modifier, e.shiftKey && !item.keyboard.canResize());
      }
      // Space scrolls the page
      e.preventDefault();
    } else if (e.key === 'Escape' && !modifier && !e.shiftKey) {
      this.anchor = null;
      this.set([]);
    } else if ((e.key === 'a' || e.key === 'A') && modifier && !e.shiftKey && multiple) {
      this.set(this.range());
      e.preventDefault();
    }
  };

  /** selects an item: alone, in or out of the selection with toggle, or with the items up to it with extend */
  private choose(target: GridsterItem, toggle: boolean, extend: boolean): void {
    const multiple = this.gridster.$options().selectable.multiple;
    const anchor = this.anchor && this.gridster.grid.includes(this.anchor) ? this.anchor : null;
    if (extend && multiple && anchor) {
      this.set(this.range(anchor, target));
      return;
    }
    this.anchor = target;
    if (!toggle) {
      this.set([target]);
    } else if (this.selected.includes(target)) {
      this.set(this.selected.filter(item => item !== target));
    } else {
      this.set(multiple ? [...this.selected, target] : [target]);
    }
  }

  /**
   * The item of this grid that was pressed, 'grid' when it was pressed outside its items, and null for a
   * press that is not its own: in a grid inside one of its items, or on its scrollbars
   */
  private pressed(e: PointerEvent): GridsterItem | 'grid' | null {
    const el = this.gridster.el;
    for (let node = e.target as Element | null; node && node !== el; node = node.parentElement) {
      const item = this.gridster.grid.find(component => component.el === node);
      if (item) {
        return item;
      }
      if (node.nodeName === 'GRIDSTER' || node.nodeName === 'GRIDSTER-ITEM') {
        return null;
      }
    }
    const box = el.getBoundingClientRect();
    const x = e.clientX - box.left - el.clientLeft;
    const y = e.clientY - box.top - el.clientTop;
    // a grid with no size has no scrollbar to press, as in a test without layout
    const onScrollbar = (el.clientWidth > 0 && x >= el.clientWidth) || (el.clientHeight > 0 && y >= el.clientHeight) || x < 0 || y < 0;
    return onScrollbar ? null : 'grid';
  }

  /** the items from one to the other, both included, in the order of the grid: row by row; all of them with neither */
  private range(from?: GridsterItem, to?: GridsterItem): GridsterItem[] {
    const ordered = this.gridster.grid.slice().sort((a, b) => a.$item().y - b.$item().y || a.$item().x - b.$item().x);
    if (!from || !to) {
      return ordered;
    }
    const start = ordered.indexOf(from);
    const end = ordered.indexOf(to);
    const items = ordered.slice(Math.min(start, end), Math.max(start, end) + 1);
    // the one pressed last is the last selected
    return start > end ? items.reverse() : items;
  }

  private set(items: GridsterItem[]): void {
    const before = this.selected;
    if (before.length === items.length && before.every((item, i) => item === items[i])) {
      return;
    }
    this.selected = items;
    // in the zone, whatever the listener that got here runs in: the app shows what the callback tells it
    this.gridster.zone.run(() => {
      for (const item of before) {
        if (!items.includes(item)) {
          item.isSelected.set(false);
        }
      }
      for (const item of items) {
        item.isSelected.set(true);
      }
      this.gridster.options().selectable?.change?.(this.items(), this.gridster);
    });
  }
}
