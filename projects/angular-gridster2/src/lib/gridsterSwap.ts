import { Gridster } from './gridster';
import { GridsterItem } from './gridsterItem';

/**
 * Changes the places of a dragged item and the ones it is dragged onto, see swap: without newPush, which swaps
 * in its push, see GridsterPushPlan.
 * @deprecated for apps: give the items their new places, see GridsterApi. The grid uses it without newPush; it will
 *   not be exported anymore in a later major version, and newPush replaces it.
 */
export class GridsterSwap {
  /** the items that changed places with the dragged one: one, or all those it was moved onto */
  private swapedItems: GridsterItem[] = [];
  private gridster: Gridster;

  constructor(private gridsterItem: GridsterItem) {
    this.gridster = gridsterItem.gridster;
  }

  destroy(): void {
    this.gridster = this.gridsterItem = null!;
    this.swapedItems = [];
  }

  swapItems(): void {
    if (this.gridster.$options().swap) {
      this.checkSwapBack();
      if (!this.swapedItems.length) {
        this.checkSwap(this.gridsterItem);
      }
    }
  }

  checkSwapBack(): void {
    if (!this.swapedItems.length) {
      return;
    }
    const places = this.swapedItems.map(swaped => ({ x: swaped.$item().x, y: swaped.$item().y }));
    for (const swaped of this.swapedItems) {
      swaped.$item().x = swaped.item().x || 0;
      swaped.$item().y = swaped.item().y || 0;
    }
    // A later push may now occupy the dragged item's original cells.
    if (
      this.swapedItems.some(swaped => this.gridster.checkCollision(swaped.$item())) ||
      this.gridster.findItemsWithItem(this.gridsterItem.item()).some(other => other !== this.gridsterItem)
    ) {
      this.swapedItems.forEach((swaped, index) => {
        swaped.$item().x = places[index].x;
        swaped.$item().y = places[index].y;
      });
    } else {
      // the dragged item stays where the pointer put it: it was moved back to its start, and a drop right
      // after passing over an item put it there instead of on the free cell under the pointer
      this.swapedItems.forEach(swaped => swaped.setSize());
      this.swapedItems = [];
    }
  }

  /** the items that have changed places with the dragged one, and where they are: for restoreState() */
  state(): { item: GridsterItem; x: number; y: number }[] {
    return this.swapedItems.map(item => ({ item, x: item.$item().x, y: item.$item().y }));
  }

  /**
   * Undoes the changes of places since state(), for a step of a drag that did not give the dragged item the
   * cells it asked for: the items that had changed places with it then are where they were
   */
  restoreState(state: { item: GridsterItem; x: number; y: number }[]): void {
    this.restoreSwapItem();
    const items = state.filter(({ item }) => this.gridster.grid.includes(item));
    for (const { item, x, y } of items) {
      item.$item().x = x;
      item.$item().y = y;
      item.setSize();
    }
    this.swapedItems = items.map(({ item }) => item);
  }

  restoreSwapItem(): void {
    for (const swaped of this.swapedItems) {
      swaped.$item().x = swaped.item().x || 0;
      swaped.$item().y = swaped.item().y || 0;
      swaped.setSize();
    }
    this.swapedItems = [];
  }

  setSwapItem(): void {
    for (const swaped of this.swapedItems) {
      // not one taken away during the drag
      if (this.gridster.grid.includes(swaped)) {
        swaped.checkItemChanges(swaped.$item(), swaped.item());
      }
    }
    this.swapedItems = [];
  }

  checkSwap(pushedBy: GridsterItem): void {
    if (!this.swapOne(pushedBy) && this.gridster.$options().swapMultiple) {
      this.swapSeveral(pushedBy);
    }
  }

  /**
   * The dragged item is on more than one item: they all take the cells it left, each moved by as many cells
   * as the dragged item, the other way, so they keep their arrangement (swapMultiple, #689). Only when all of them fit there.
   */
  private swapSeveral(pushedBy: GridsterItem): boolean {
    const $item = pushedBy.$item();
    const item = pushedBy.item();
    const x = (item.x || 0) - $item.x;
    const y = (item.y || 0) - $item.y;
    const others = this.gridster.findItemsWithItem($item).filter(other => other !== this.gridster.guest);
    // each where it is saved: a pushed item can still move back along its path before the drop
    if (
      (!x && !y) ||
      others.length < 2 ||
      others.some(other => !other.canBeDragged() || other.$item().x !== other.item().x || other.$item().y !== other.item().y)
    ) {
      return false;
    }
    for (const other of others) {
      other.$item().x += x;
      other.$item().y += y;
    }
    if (this.gridster.checkCollision($item) || others.some(other => this.gridster.checkCollision(other.$item()))) {
      for (const other of others) {
        other.$item().x -= x;
        other.$item().y -= y;
      }
      return false;
    }
    others.forEach(other => other.setSize());
    this.swapedItems = others;
    if (this.gridster.$options().swapWhileDragging) {
      this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
      this.setSwapItem();
    }
    return true;
  }

  /** @returns whether the dragged item changed places with the one item it is on */
  private swapOne(pushedBy: GridsterItem): boolean {
    const $item = pushedBy.$item();
    const item = pushedBy.item();
    let gridsterItemCollision;
    if (this.gridster.$options().swapWhileDragging) {
      gridsterItemCollision = this.gridster.checkCollisionForSwaping($item);
    } else {
      gridsterItemCollision = this.gridster.checkCollision($item);
    }
    if (gridsterItemCollision && gridsterItemCollision !== true && gridsterItemCollision.canBeDragged()) {
      const gridsterItemCollide: GridsterItem = gridsterItemCollision;
      const collide$item = gridsterItemCollide.$item();
      // A pushed item can still move back along its path before drop.
      if (collide$item.x !== gridsterItemCollide.item().x || collide$item.y !== gridsterItemCollide.item().y) {
        return false;
      }
      const copyX = $item.x;
      const copyCollisionX = collide$item.x;
      const copyCollisionY = collide$item.y;
      const copyY = $item.y;
      const diffX = copyX - copyCollisionX;
      const diffY = copyY - copyCollisionY;
      collide$item.x = item.x - diffX;
      collide$item.y = item.y - diffY;
      $item.x = gridsterItemCollide.item().x + diffX;
      $item.y = gridsterItemCollide.item().y + diffY;
      const differentSize = collide$item.cols !== $item.cols || collide$item.rows !== $item.rows;
      // the dragged item covers the first cell of the item it lands on, not only an edge of it
      const coversOrigin =
        copyX <= copyCollisionX && copyCollisionX < copyX + $item.cols && copyY <= copyCollisionY && copyCollisionY < copyY + $item.rows;
      if (this.gridster.checkCollision(collide$item) || this.gridster.checkCollision($item)) {
        $item.x = copyX;
        $item.y = copyY;
        collide$item.x = copyCollisionX;
        collide$item.y = copyCollisionY;
        // items of different sizes rarely fit that way: the item it lands on takes the dragged item's place,
        // and the dragged item stays where it is, as soon as both fit (#882)
        if (!differentSize || !coversOrigin) {
          return false;
        }
        collide$item.x = item.x;
        collide$item.y = item.y;
        if (this.gridster.checkCollision(collide$item) || this.gridster.checkCollision($item)) {
          collide$item.x = copyCollisionX;
          collide$item.y = copyCollisionY;
          return false;
        }
      }
      gridsterItemCollide.setSize();
      this.swapedItems = [gridsterItemCollide];
      if (this.gridster.$options().swapWhileDragging) {
        this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
        this.setSwapItem();
      }
      return true;
    }
    return false;
  }
}
