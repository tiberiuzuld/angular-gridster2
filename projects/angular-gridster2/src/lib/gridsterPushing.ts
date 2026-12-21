import type { GridsterItem } from './gridsterItem';
import { GridsterPush } from './gridsterPush';
import { GridsterPushPlan } from './gridsterPushPlan';
import { GridsterPushResize } from './gridsterPushResize';
import { GridsterSwap } from './gridsterSwap';

/**
 * The push for a drag, a resize or a call of the api: the new one with newPush, or the one before it. Typed as the one
 * before it, as the push of an item's drag and resize is for apps until the next major version: the new one has all
 * its methods, but not its fields, and its snapshot() holds other data.
 * @param kind a drag also swaps, and a resize also makes items smaller, in the new push: see createSwap()
 */
export function createPush(item: GridsterItem, allowPushBack = false, kind: 'drag' | 'resize' | 'other' = 'other'): GridsterPush {
  return item.gridster.$options().newPush
    ? (new GridsterPushPlan(item, allowPushBack, kind) as unknown as GridsterPush)
    : new GridsterPush(item, allowPushBack);
}

/** the swap of a drag: with newPush the push swaps, see GridsterPushPlan, and this does nothing */
export function createSwap(item: GridsterItem): GridsterSwap {
  return item.gridster.$options().newPush ? (new SwapInPush() as unknown as GridsterSwap) : new GridsterSwap(item);
}

/** what makes items smaller for a resize: with newPush the push does, see GridsterPushPlan, and this does nothing */
export function createPushResize(item: GridsterItem): GridsterPushResize {
  return item.gridster.$options().newPush ? (new PushResizeInPush() as unknown as GridsterPushResize) : new GridsterPushResize(item);
}

/** GridsterSwap, for a drag that the new push swaps for: the undo and the saving are those of the push */
class SwapInPush {
  swapItems(): void {
    // the push does it
  }
  checkSwapBack(): void {
    // the push does it
  }
  checkSwap(): void {
    // the push does it
  }
  state(): [] {
    return [];
  }
  restoreState(): void {
    // the push does it
  }
  restoreSwapItem(): void {
    // the push does it
  }
  setSwapItem(): void {
    // the push does it
  }
  destroy(): void {
    // the push does it
  }
}

/** GridsterPushResize, for a resize that the new push makes the items smaller for */
class PushResizeInPush {
  readonly fromSouth = 'fromSouth';
  readonly fromNorth = 'fromNorth';
  readonly fromEast = 'fromEast';
  readonly fromWest = 'fromWest';
  pushItems(): boolean {
    return false;
  }
  restoreItems(): void {
    // the push does it
  }
  setPushedItems(): void {
    // the push does it
  }
  checkPushBack(): void {
    // the push does it
  }
  destroy(): void {
    // the push does it
  }
}
