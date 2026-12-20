import type { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import type { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig, GridsterItemPlace } from './gridsterItemConfig';
import { GridsterPush } from './gridsterPush';
import { GridsterUtils } from './gridsterUtils';

type Pointer = Pick<MouseEvent, 'clientX' | 'clientY'>;

/** where an item dragged out of its grid was dropped: on a grid that takes it, at a place it can have there, or not */
export interface DragOutDrop {
  target: Gridster | null;
  place: GridsterItemPlace | null;
  /** the items the target moved out of the way stay there: the item is added at the place */
  keep(): void;
  /** they go back: the item is not added */
  undo(): void;
}

/** the list of a grid, see GridsterConfig.items */
type ItemList = GridsterItemConfig[] | { (): GridsterItemConfig[]; update(change: (items: GridsterItemConfig[]) => GridsterItemConfig[]): void };

function listOf(gridster: Gridster): ItemList | null {
  const items = gridster.options().items;
  return Array.isArray(items) || (typeof items === 'function' && typeof items.update === 'function') ? items : null;
}

/**
 * Moves an item dropped on another grid from the list of its grid to the list of that one, at the place given,
 * when both grids say what their list is (GridsterConfig.items)
 * @returns whether it did
 */
export function moveToGrid(item: GridsterItemConfig, place: GridsterItemPlace, from: Gridster, to: Gridster): boolean {
  const source = listOf(from);
  const target = listOf(to);
  if (!source || !target) {
    return false;
  }
  if (Array.isArray(source)) {
    const index = source.indexOf(item);
    if (index > -1) {
      source.splice(index, 1);
    }
  } else {
    source.update(items => items.filter(other => other !== item));
  }
  item.x = place.x;
  item.y = place.y;
  if (Array.isArray(target)) {
    target.push(item);
  } else {
    target.update(items => [...items, item]);
  }
  // the lists changed in place: the templates that render them are checked
  from.cdRef.markForCheck();
  to.cdRef.markForCheck();
  return true;
}

/** every grid by its element: the grids an item can be dragged onto, see Draggable.dragOut */
const grids = new WeakMap<Element, Gridster>();

export function registerGrid(gridster: Gridster): void {
  grids.set(gridster.el, gridster);
}

/**
 * An item dragged out of its grid, see Draggable.dragOut. Outside, the item is fixed to the window under the
 * pointer, so the grid does not clip it, and its grid shows as it was before the drag. Over another grid that
 * takes items (acceptItems), that grid shows the cells the item would get, and pushes its own items out of the
 * way as for one of them (pushItems).
 */
export class GridsterDragOut {
  /** the item is outside its grid */
  active = false;
  private target: Gridster | null = null;
  /** the cells in the target, with what the item is: the target checks its own limits against it */
  private candidate: GridsterItemConfig | null = null;
  /** the candidate has a place in the target */
  private placed = false;
  /** pushes the items of the target out of the way of the candidate */
  private push: GridsterPush | null = null;
  /** the candidate as an item of the target: all there is of it is where it is */
  private guest: GridsterItem | null = null;
  private lastPointer: Pointer | null = null;
  /** where the pointer holds the item, from its top left corner */
  private grab = { x: 0, y: 0 };
  /** whether each grid met in this drag takes the item */
  private accepted = new Map<Gridster, boolean>();

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster
  ) {}

  /** the start of a drag: where in the item the pointer is */
  start(pointer: Pointer): void {
    const box = this.gridsterItem.el.getBoundingClientRect();
    this.grab = { x: pointer.clientX - box.left, y: pointer.clientY - box.top };
    this.accepted.clear();
  }

  /**
   * Whether the pointer is outside the grid of the item: past its edges, or over another grid that takes the
   * item, as one inside an item of this grid
   */
  isOutside(pointer: Pointer): boolean {
    const over = this.gridUnder(pointer);
    if (over && over !== this.gridster && this.accepts(over)) {
      return true;
    }
    const box = this.gridster.el.getBoundingClientRect();
    return pointer.clientX < box.left || pointer.clientX > box.right || pointer.clientY < box.top || pointer.clientY > box.bottom;
  }

  /** puts the item under the pointer, outside its grid, and shows where it would go in the grid under it */
  move(pointer: Pointer): void {
    const { el, renderer } = this.gridsterItem;
    if (!this.active) {
      this.active = true;
      renderer.addClass(el, 'gridster-item-outside');
      renderer.setStyle(el, 'position', 'fixed');
      renderer.setStyle(el, 'right', 'auto');
      renderer.setStyle(el, 'transform', 'none');
    }
    const left = pointer.clientX - this.grab.x;
    const top = pointer.clientY - this.grab.y;
    renderer.setStyle(el, 'left', left + 'px');
    renderer.setStyle(el, 'top', top + 'px');

    const over = this.gridUnder(pointer);
    const target = over && over !== this.gridster && this.accepts(over) ? over : null;
    if (target !== this.target) {
      this.leaveTarget();
      if (target) {
        this.enterTarget(target);
      }
    }
    if (target) {
      this.placeIn(target, this.cellsIn(target, left, top), pointer);
    }
    this.lastPointer = { clientX: pointer.clientX, clientY: pointer.clientY };
  }

  private enterTarget(target: Gridster): void {
    const candidate: GridsterItemConfig = { ...this.gridsterItem.$item() };
    this.target = target;
    this.candidate = candidate;
    this.placed = false;
    // the target pushes for the item as for one of its own: all a push needs of it is where it is
    this.guest = { $item: () => candidate, gridster: target } as unknown as GridsterItem;
    this.push = new GridsterPush(this.guest, true);
    target.dragInProgress = true;
  }

  /** moves the item to other cells of the target, as a drag of one of its own items would: it pushes what is there */
  private placeIn(target: Gridster, cell: { x: number; y: number }, pointer: Pointer): void {
    const candidate = this.candidate!;
    const push = this.push!;
    const previous = this.placed ? { x: candidate.x, y: candidate.y } : null;
    if (!previous || previous.x !== cell.x || previous.y !== cell.y) {
      candidate.x = cell.x;
      candidate.y = cell.y;
      // the items of the target keep off its cells, as they are pushed and as they go back
      target.guest = this.guest;
      // from the cells it had; as it comes in, from where the pointer comes
      const rtl = target.$options().dirType === DirTypes.RTL ? -1 : 1;
      const from = previous ?? {
        x: cell.x - Math.sign(pointer.clientX - (this.lastPointer?.clientX ?? pointer.clientX)) * rtl,
        y: cell.y - Math.sign(pointer.clientY - (this.lastPointer?.clientY ?? pointer.clientY))
      };
      let direction = push.fromNorth;
      if (from.x < cell.x) {
        direction = push.fromWest;
      } else if (from.x > cell.x) {
        direction = push.fromEast;
      } else if (from.y > cell.y) {
        direction = push.fromSouth;
      }
      push.pushItems(direction, target.$options().disablePushOnDrag, previous ?? undefined);
      if (!target.checkCollision(candidate)) {
        this.placed = true;
      } else if (previous) {
        candidate.x = previous.x;
        candidate.y = previous.y;
      }
      push.checkPushBack();
      if (!this.placed) {
        target.guest = null;
      }
    }
    target.movingItem = this.placed ? candidate : null;
    // with the compact type of the target: the place the item would end at
    target.previewStyle(true);
    // the items it pushed can be past the last row or column
    target.zone.run(() => target.updateGrid());
  }

  /** the item is back in its grid, or dropped: where it was dropped, when it was outside */
  end(): DragOutDrop | null {
    if (!this.active) {
      return null;
    }
    this.active = false;
    const { el, renderer } = this.gridsterItem;
    renderer.removeClass(el, 'gridster-item-outside');
    for (const style of ['position', 'left', 'top', 'right', 'transform']) {
      renderer.removeStyle(el, style);
    }
    // back to where its grid has it
    this.gridsterItem.setSize();
    const { target, candidate, push } = this;
    const place = candidate && this.placed ? { x: candidate.x, y: candidate.y, cols: candidate.cols, rows: candidate.rows } : null;
    this.hidePreview();
    this.target = this.candidate = this.push = this.guest = this.lastPointer = null;
    const settle = (keep: boolean): void => {
      if (!push) {
        return;
      }
      // not in a target that is gone by now
      if (target?.emptyCell) {
        if (keep && place) {
          push.setPushedItems();
        } else {
          push.restoreItems();
        }
      }
      push.destroy();
    };
    return { target, place, keep: () => settle(true), undo: () => settle(false) };
  }

  /** the item is not over the target anymore: its items go back */
  private leaveTarget(): void {
    const { target, push } = this;
    if (push) {
      if (target?.emptyCell) {
        push.restoreItems();
      }
      push.destroy();
    }
    this.hidePreview();
    this.target = this.candidate = this.push = this.guest = null;
  }

  private hidePreview(): void {
    const target = this.target;
    if (!target?.emptyCell) {
      return;
    }
    if (target.movingItem === this.candidate) {
      target.movingItem = null;
      target.previewStyle();
    }
    if (target.guest === this.guest) {
      target.guest = null;
    }
    target.dragInProgress = false;
    target.zone.run(() => target.updateGrid());
  }

  private accepts(target: Gridster): boolean {
    let accepted = this.accepted.get(target);
    if (accepted === undefined) {
      const accept = target.options().acceptItems;
      accepted = typeof accept === 'function' ? !!accept(this.gridsterItem.item(), this.gridster) : !!accept;
      this.accepted.set(target, accepted);
    }
    // not one that is gone, stacks its items for a narrow screen, or is busy with an item of its own
    return accepted && !!target.emptyCell && !target.mobile && (target === this.target || !target.dragInProgress);
  }

  /** the grid of the topmost element under the pointer, the dragged item aside */
  private gridUnder(pointer: Pointer): Gridster | null {
    if (typeof document.elementsFromPoint !== 'function') {
      return null;
    }
    const dragged = this.gridsterItem.el;
    let root: DocumentOrShadowRoot = document;
    let top: Element | null = null;
    // into the shadow roots: from outside, the element under the pointer is their host
    for (let depth = 0; depth < 20; depth++) {
      const found: Element | undefined = root
        .elementsFromPoint(pointer.clientX, pointer.clientY)
        .find(el => !GridsterUtils.containsFlat(dragged, el));
      if (!found || found === top) {
        break;
      }
      top = found;
      if (!found.shadowRoot) {
        break;
      }
      root = found.shadowRoot;
    }
    for (let el = top; el; el = GridsterUtils.flatParent(el)) {
      const grid = grids.get(el);
      if (grid) {
        return grid;
      }
    }
    return null;
  }

  /** the cells of the target under the item, whose top left corner is at left and top in the window */
  private cellsIn(target: Gridster, left: number, top: number): GridsterItemConfig {
    const el = target.el;
    const box = el.getBoundingClientRect();
    const $options = target.$options();
    const outer = (value: number | null): number => ($options.outerMargin ? (value ?? $options.margin) : 0);
    const $item = this.gridsterItem.$item();
    let x: number;
    if ($options.dirType === DirTypes.RTL) {
      // columns count from the right edge, where scrollLeft is 0 and goes negative
      const borderRight = el.offsetWidth - el.clientLeft - el.clientWidth;
      const start = box.right - borderRight - outer($options.outerMarginRight) - el.scrollLeft;
      x = start - (left + this.gridsterItem.el.offsetWidth);
    } else {
      x = left - (box.left + el.clientLeft + outer($options.outerMarginLeft) - el.scrollLeft);
    }
    const y = top - (box.top + el.clientTop + outer($options.outerMarginTop) - el.scrollTop);
    const column = Math.round(x / target.curColWidth);
    const row = Math.round(y / target.curRowHeight);
    return {
      ...$item,
      // inside the grid, when the item is partly past its first or last column or row
      x: Math.max(0, Math.min(column, $options.maxCols - $item.cols)),
      y: Math.max(0, Math.min(row, $options.maxRows - $item.rows))
    };
  }
}
