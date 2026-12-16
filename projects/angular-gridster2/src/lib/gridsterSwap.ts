import { Gridster } from './gridster';
import { GridsterItem } from './gridsterItem';

export class GridsterSwap {
  private swapedItem: GridsterItem | undefined;
  private gridster: Gridster;

  constructor(private gridsterItem: GridsterItem) {
    this.gridster = gridsterItem.gridster;
  }

  destroy(): void {
    this.gridster = this.gridsterItem = this.swapedItem = null!;
  }

  swapItems(): void {
    if (this.gridster.$options().swap) {
      this.checkSwapBack();
      if (!this.swapedItem) {
        this.checkSwap(this.gridsterItem);
      }
    }
  }

  checkSwapBack(): void {
    if (this.swapedItem) {
      const $item = this.swapedItem.$item();
      const item = this.swapedItem.item();
      const x: number = $item.x;
      const y: number = $item.y;
      $item.x = item.x || 0;
      $item.y = item.y || 0;
      // A later push may now occupy the dragged item's original cells.
      if (
        this.gridster.checkCollision($item) ||
        this.gridster.findItemsWithItem(this.gridsterItem.item()).some(other => other !== this.gridsterItem)
      ) {
        $item.x = x;
        $item.y = y;
      } else {
        // the dragged item stays where the pointer put it: it was moved back to its start, and a drop right
        // after passing over an item put it there instead of on the free cell under the pointer
        this.swapedItem.setSize();
        this.swapedItem = undefined;
      }
    }
  }

  restoreSwapItem(): void {
    if (this.swapedItem) {
      const $item = this.swapedItem.$item();
      const item = this.swapedItem.item();
      $item.x = item.x || 0;
      $item.y = item.y || 0;
      this.swapedItem.setSize();
      this.swapedItem = undefined;
    }
  }

  setSwapItem(): void {
    if (this.swapedItem) {
      this.swapedItem.checkItemChanges(this.swapedItem.$item(), this.swapedItem.item());
      this.swapedItem = undefined;
    }
  }

  checkSwap(pushedBy: GridsterItem): void {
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
        return;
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
          return;
        }
        collide$item.x = item.x;
        collide$item.y = item.y;
        if (this.gridster.checkCollision(collide$item) || this.gridster.checkCollision($item)) {
          collide$item.x = copyCollisionX;
          collide$item.y = copyCollisionY;
          return;
        }
      }
      gridsterItemCollide.setSize();
      this.swapedItem = gridsterItemCollide;
      if (this.gridster.$options().swapWhileDragging) {
        this.gridsterItem.checkItemChanges(this.gridsterItem.$item(), this.gridsterItem.item());
        this.setSwapItem();
      }
    }
  }
}
