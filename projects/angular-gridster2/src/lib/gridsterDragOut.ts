import type { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import type { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig, GridsterItemPlace } from './gridsterItemConfig';
import { GridsterGuest } from './gridsterGuest';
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

export function listOf(gridster: Gridster): ItemList | null {
  const items = gridster.options().items;
  return Array.isArray(items) || (typeof items === 'function' && typeof items.update === 'function') ? items : null;
}

/** adds an item to the list of a grid, when the grid says what that is (GridsterConfig.items); whether it did */
export function addToList(item: GridsterItemConfig, gridster: Gridster): boolean {
  const list = listOf(gridster);
  if (!list) {
    return false;
  }
  if (Array.isArray(list)) {
    list.push(item);
  } else {
    list.update(items => [...items, item]);
  }
  // an array changed in place: the template that renders it is checked
  gridster.cdRef.markForCheck();
  return true;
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
  addToList(item, to);
  // the list changed in place: the template that renders it is checked
  from.cdRef.markForCheck();
  return true;
}

/**
 * A place in a grid for an item that comes with another one dropped on it: the place asked, or the first free
 * cells of the grid when the item cannot be there
 * @param taken the items that came before it, which the grid does not have yet
 */
export function roomIn(grid: Gridster, wanted: GridsterItemConfig, taken: GridsterItemConfig[]): GridsterItemPlace | null {
  const free = (place: GridsterItemConfig): boolean =>
    !grid.checkGridCollision(place) &&
    ![...grid.grid, ...grid.arriving].some(other => grid.checkCollisionTwoItems(other.$item(), place)) &&
    !taken.some(other => grid.checkCollisionTwoItems(other, place));
  if (free(wanted)) {
    return { x: wanted.x, y: wanted.y, cols: wanted.cols, rows: wanted.rows };
  }
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.columns; x++) {
      if (free({ ...wanted, x, y })) {
        return { x, y, cols: wanted.cols, rows: wanted.rows };
      }
    }
  }
  return null;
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
  /** the item as a guest of the target: it has cells there, and the target pushes its own items for it */
  private guest: GridsterGuest | null = null;
  /** where the pointer holds the item, from its top left corner */
  private grab = { x: 0, y: 0 };
  /** whether each grid met in this drag takes the item */
  private accepted = new Map<Gridster, boolean>();
  /** the others of the group of the item, by how far each is from it: they go with it, see roomIn() */
  companions: { item: GridsterItemConfig; x: number; y: number }[] = [];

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
      this.guest?.leave();
      this.showCompanions(this.target, null);
      this.target = target;
      // the target checks its own limits against what the item is
      this.guest = target ? new GridsterGuest(target, { ...this.gridsterItem.$item() }) : null;
    }
    if (target && this.guest) {
      this.guest.moveTo(this.cellsIn(target, left, top), pointer);
      this.showCompanions(target, this.guest.placed ? this.guest.item : null);
    }
  }

  /** shows in the grid under the item where the others of its group would go with it, or nothing */
  private showCompanions(target: Gridster | null, place: GridsterItemConfig | null): void {
    if (!target || !target.emptyCell) {
      return;
    }
    const places: GridsterItemConfig[] = [];
    if (place) {
      const taken = [place];
      for (const other of this.companions) {
        const room = roomIn(target, { ...other.item, x: place.x + other.x, y: place.y + other.y }, taken);
        if (room) {
          taken.push({ ...other.item, ...room });
          places.push(room);
        }
      }
    }
    const shown = target.guestPlaces();
    if (shown.length !== places.length || shown.some((one, index) => one.x !== places[index].x || one.y !== places[index].y)) {
      target.zone.run(() => target.guestPlaces.set(places));
    }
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
    const target = this.target;
    this.showCompanions(target, null);
    const ended = this.guest?.end();
    this.target = this.guest = null;
    return { target, place: ended?.place ?? null, keep: () => ended?.keep(), undo: () => ended?.undo() };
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
