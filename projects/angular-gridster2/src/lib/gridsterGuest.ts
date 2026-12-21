import type { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import type { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig, GridsterItemPlace } from './gridsterItemConfig';
import { createPush } from './gridsterPushing';
import { GridsterPusher } from './gridsterPushPlan';

type Pointer = Pick<MouseEvent, 'clientX' | 'clientY'>;

/** how a guest ended: with the place it has in the grid, if it has one */
export interface GuestEnd {
  place: GridsterItemPlace | null;
  /** the items the grid moved out of the way stay there: the item is added at the place */
  keep(): void;
  /** they go back: the item is not added */
  undo(): void;
}

/**
 * An item that is not in a grid yet and is dragged over it: one of another grid (Draggable.dragOut), or a new
 * one (pushItemsOnDrop). The grid shows the cells it would get, and pushes its own items out of the way as for
 * the drag of one of them (pushItems), until the item leaves or is dropped.
 */
export class GridsterGuest {
  /** the item has a place in the grid */
  placed = false;
  /** the item as an item of the grid, for a push: all there is of it is where it is */
  private readonly guest: GridsterItem;
  private readonly push: GridsterPusher;
  private lastPointer: Pointer | null = null;
  private ended = false;

  /** @param item the item as the grid sees it: its size, its limits and its layer; its place is set as it moves */
  constructor(
    private readonly gridster: Gridster,
    readonly item: GridsterItemConfig
  ) {
    this.guest = { $item: () => item, gridster } as unknown as GridsterItem;
    this.push = createPush(this.guest, true);
    gridster.dragInProgress = true;
  }

  /** moves the item to other cells of the grid, as a drag of one of its own items would: it pushes what is there */
  moveTo(cell: { x: number; y: number }, pointer: Pointer): void {
    const { gridster, item, push } = this;
    if (this.ended || !gridster.emptyCell) {
      return;
    }
    const previous = this.placed ? { x: item.x, y: item.y } : null;
    const wasPlaced = this.placed;
    if (!previous || previous.x !== cell.x || previous.y !== cell.y) {
      item.x = cell.x;
      item.y = cell.y;
      // the items of the grid keep off its cells, as they are pushed and as they go back
      gridster.guest = this.guest;
      // from the cells it had; as it comes in, from where the pointer comes
      const rtl = gridster.$options().dirType === DirTypes.RTL ? -1 : 1;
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
      push.pushItems(direction, gridster.$options().disablePushOnDrag, previous ?? undefined);
      if (!gridster.checkCollision(item)) {
        this.placed = true;
      } else if (previous) {
        item.x = previous.x;
        item.y = previous.y;
      }
      push.checkPushBack();
      if (!this.placed) {
        gridster.guest = null;
      }
    }
    this.lastPointer = { clientX: pointer.clientX, clientY: pointer.clientY };
    const moved = this.placed !== wasPlaced || (!!previous && (previous.x !== item.x || previous.y !== item.y));
    if (!moved && gridster.movingItem === (this.placed ? item : null)) {
      // nothing new to show: a drag over the grid tells where it is many times a second
      return;
    }
    gridster.movingItem = this.placed ? item : null;
    // with the compact type of the grid: the place the item would end at
    gridster.previewStyle(true);
    // the items it pushed can be past the last row or column
    gridster.zone.run(() => gridster.updateGrid());
  }

  /** the item is not over the grid anymore: the items of the grid go back */
  leave(): void {
    this.end().undo();
  }

  /** the item was dropped, or is gone: the preview goes, and the items of the grid stay or go back as told */
  end(): GuestEnd {
    const { gridster, item, push } = this;
    const place = this.placed && !this.ended ? { x: item.x, y: item.y, cols: item.cols, rows: item.rows } : null;
    let settled = this.ended;
    if (!this.ended) {
      // until the items are kept or back, see Gridster.settle()
      gridster.settling++;
      this.ended = true;
      // not in a grid that is gone by now
      if (gridster.emptyCell) {
        if (gridster.movingItem === item) {
          gridster.movingItem = null;
          gridster.previewStyle();
        }
        if (gridster.guest === this.guest) {
          gridster.guest = null;
        }
        try {
          gridster.dragInProgress = false;
          gridster.zone.run(() => gridster.updateGrid());
        } catch (error) {
          // a callback of the app threw: nobody gets to settle it
          gridster.settling--;
          throw error;
        }
      }
    }
    const settle = (keep: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        if (gridster.emptyCell) {
          if (keep && place) {
            push.setPushedItems();
          } else {
            push.restoreItems();
          }
        }
      } finally {
        gridster.settling--;
        push.destroy();
      }
    };
    return { place, keep: () => settle(true), undo: () => settle(false) };
  }
}
