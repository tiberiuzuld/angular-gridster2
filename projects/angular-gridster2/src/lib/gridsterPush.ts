import { Gridster } from './gridster';
import { GridsterItem } from './gridsterItem';

export class GridsterPush {
  public fromSouth = 'fromSouth';
  public fromNorth = 'fromNorth';
  public fromEast = 'fromEast';
  public fromWest = 'fromWest';
  private pushedItems: GridsterItem[] = [];
  private pushedItemsTemp: GridsterItem[] = [];
  private pushedItemsTempPath: { x: number; y: number }[][] = [];
  private pushedItemsPath: { x: number; y: number }[][] = [];
  private gridster: Gridster;
  private pushedItemsOrder: GridsterItem[];
  private tryPattern: {
    fromEast: ((gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem) => boolean)[];
    fromWest: ((gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem) => boolean)[];
    fromNorth: ((gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem) => boolean)[];
    fromSouth: ((gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem) => boolean)[];
  } = {
    fromEast: [this.tryWest, this.trySouth, this.tryNorth],
    fromWest: [this.tryEast, this.trySouth, this.tryNorth],
    fromNorth: [this.trySouth, this.tryEast, this.tryWest],
    fromSouth: [this.tryNorth, this.tryEast, this.tryWest]
  };
  private iteration = 0;
  /** where each pushed item was last reported to be, see report() */
  private readonly shown = new Map<GridsterItem, { x: number; y: number }>();
  private previous?: { x: number; y: number };
  private readonly activePushes = new Set<GridsterItem>();
  /** an item is inserted, see Draggable.insertLine: what it lands on only moves that way, down or to the end */
  private inserting: 'south' | 'east' | null = null;

  /**
   * @param allowPushBack whether an item the moved item lands on can take the place the moved item
   * has just left: true for a drag; a resize leaves no place behind
   */
  constructor(
    private gridsterItem: GridsterItem,
    private readonly allowPushBack = false
  ) {
    this.gridster = gridsterItem.gridster;
  }

  destroy(): void {
    this.gridster = this.gridsterItem = null!;
  }

  /**
   * @param previous where the moved item was before this move: an item it lands on can take those cells
   *   when it cannot be pushed further (with allowPushBack)
   * @param insert the item is inserted at its place, see Draggable.insertLine: the items it lands on move
   *   down ('south') or to the end of the row ('east') and no other way, also in a grid that does not push
   */
  pushItems(direction: string, disable?: boolean, previous?: { x: number; y: number }, insert: 'south' | 'east' | null = null): boolean {
    if ((this.gridster.$options().pushItems && !disable) || insert) {
      this.previous = previous;
      this.pushedItemsOrder = [];
      this.iteration = 0;
      this.inserting = insert;
      const pushed = this.push(this.gridsterItem, insert === 'south' ? this.fromNorth : insert === 'east' ? this.fromWest : direction);
      this.inserting = null;
      if (!pushed) {
        this.restoreTempItems();
      }
      this.pushedItemsOrder = [];
      this.pushedItemsTemp = [];
      this.pushedItemsTempPath = [];
      this.report();
      return pushed;
    } else {
      return false;
    }
  }

  restoreTempItems(): void {
    let i = this.pushedItemsTemp.length - 1;
    for (; i > -1; i--) {
      this.removeFromTempPushed(this.pushedItemsTemp[i]);
    }
  }

  restoreItems(): void {
    let i = 0;
    const l: number = this.pushedItems.length;
    let pushedItem: GridsterItem;
    for (; i < l; i++) {
      pushedItem = this.pushedItems[i];
      pushedItem.$item().x = pushedItem.item().x || 0;
      pushedItem.$item().y = pushedItem.item().y || 0;
      pushedItem.setSize();
    }
    this.pushedItems = [];
    this.pushedItemsPath = [];
    // back to their own places
    this.report();
    this.shown.clear();
  }

  setPushedItems(): void {
    let i = 0;
    const l: number = this.pushedItems.length;
    let pushedItem: GridsterItem;
    for (; i < l; i++) {
      pushedItem = this.pushedItems[i];
      // not one taken away during the drag
      if (this.gridster.grid.includes(pushedItem)) {
        pushedItem.checkItemChanges(pushedItem.$item(), pushedItem.item());
      }
    }
    // an item the drop sends back, as one its new place is not valid for
    this.report();
    this.pushedItems = [];
    this.pushedItemsPath = [];
    this.shown.clear();
  }

  checkPushBack(): void {
    let i: number = this.pushedItems.length - 1;
    let change = false;
    for (; i > -1; i--) {
      if (this.checkPushedItem(this.pushedItems[i], i)) {
        change = true;
      }
    }
    if (change) {
      this.checkPushBack();
    } else {
      this.report();
    }
  }

  /**
   * An item pushes an item that can be dragged, or that says it can be pushed: an item that cannot be dragged
   * stays in place, unless pushEnabled says otherwise. A grid that turns dragging off still pushes on resize (#507)
   */
  static canBePushed(item: GridsterItem): boolean {
    const $item = item.$item();
    return $item.pushEnabled ?? $item.dragEnabled !== false;
  }

  /** tells the app about each item that shows at another place since the last report, see GridsterItem.pushed() */
  private report(): void {
    if (!this.gridster) {
      return;
    }
    const moved: [GridsterItem, { x: number; y: number }][] = [];
    for (const item of new Set([...this.pushedItems, ...this.shown.keys()])) {
      if (!this.gridster.grid.includes(item)) {
        // taken away during the drag
        continue;
      }
      const $item = item.$item();
      const last = this.shown.get(item) ?? { x: item.item().x || 0, y: item.item().y || 0 };
      if ($item.x !== last.x || $item.y !== last.y) {
        const place = { x: $item.x, y: $item.y };
        this.shown.set(item, place);
        moved.push([item, { ...place }]);
      }
    }
    // the drag runs outside the zone: one change detection for all the items of this step, and none without a push
    if (moved.length) {
      this.gridster.zone.run(() => moved.forEach(([item, place]) => item.pushed(place)));
    }
  }

  private push(gridsterItem: GridsterItem, direction: string): boolean {
    if (this.iteration > 100) {
      console.warn('max iteration reached');
      return false;
    }
    if (this.gridster.checkGridCollision(gridsterItem.$item())) {
      return false;
    }
    if (direction === '') {
      return false;
    }
    const conflicts: GridsterItem[] = this.gridster.findItemsWithItem(gridsterItem.$item());
    // the items furthest along the push go first, so they make room for the others instead of being pushed
    // past by them, which would reverse their order. Along the push's own axis, then along the axis of the
    // first other direction it tries (south for a push to the side, east for a push up or down) (#818)
    const vertical = direction === this.fromNorth || direction === this.fromSouth;
    const sign = direction === this.fromNorth || direction === this.fromWest ? -1 : 1;
    conflicts.sort((a, b) => {
      const $a = a.$item();
      const $b = b.$item();
      return vertical ? sign * ($a.y - $b.y) || $b.x - $a.x : sign * ($a.x - $b.x) || $b.y - $a.y;
    });
    let makePush = true;
    // Each child records its own pushes before we record that child.
    const start = this.pushedItemsOrder.length;
    this.activePushes.add(gridsterItem);
    for (const itemCollision of conflicts) {
      // The dragged item and its active push chain already occupy their target cells, see canBePushed()
      if (this.activePushes.has(itemCollision) || !GridsterPush.canBePushed(itemCollision)) {
        makePush = false;
        break;
      }
      const p = this.pushedItemsTemp.indexOf(itemCollision);
      if (p > -1 && this.pushedItemsTempPath[p].length > 10) {
        // stop if item is pushed more than 10 times to break infinite loops
        makePush = false;
        break;
      }
      if (
        !this.tryPattern[direction].some(tryPush => tryPush.call(this, itemCollision, gridsterItem)) &&
        // an item the dragged item moves onto can take the place the dragged item has just left. Only
        // these: further along the chain, pushing back reorders items the drag never reached (#933, #941)
        !(this.allowPushBack && !this.inserting && gridsterItem === this.gridsterItem && this.tryBack(itemCollision, gridsterItem, direction))
      ) {
        makePush = false;
        break;
      }
      this.pushedItemsOrder.push(itemCollision);
    }
    this.activePushes.delete(gridsterItem);
    if (!makePush) {
      while (this.pushedItemsOrder.length > start) {
        const itemCollision = this.pushedItemsOrder.pop()!;
        this.removeFromTempPushed(itemCollision);
        this.removeFromPushedItem(itemCollision);
      }
    }
    this.iteration++;
    return makePush;
  }

  /**
   * Moves an item the dragged item landed on to the other side of it, toward where the dragged item came
   * from, if those cells are free: it never pushes further, so items the drag did not reach keep their place
   */
  private tryBack(gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem, direction: string): boolean {
    const $options = this.gridster.$options();
    const $item = gridsterItemCollide.$item();
    const moving = gridsterItem.$item();
    const allowed: Record<string, boolean> = {
      fromNorth: $options.pushDirections.north,
      fromSouth: $options.pushDirections.south,
      fromEast: $options.pushDirections.east,
      fromWest: $options.pushDirections.west
    };
    if (!allowed[direction]) {
      return false;
    }
    this.addToTempPushed(gridsterItemCollide);
    if (direction === this.fromNorth) {
      $item.y = moving.y - $item.rows;
    } else if (direction === this.fromSouth) {
      $item.y = moving.y + moving.rows;
    } else if (direction === this.fromWest) {
      $item.x = moving.x - $item.cols;
    } else {
      $item.x = moving.x + moving.cols;
    }
    // only into the cells the moved item has just left
    const left = this.previous;
    const intoLeftCells =
      !!left && $item.x < left.x + moving.cols && $item.x + $item.cols > left.x && $item.y < left.y + moving.rows && $item.y + $item.rows > left.y;
    if (intoLeftCells && !this.gridster.checkGridCollision($item) && !this.gridster.findItemWithItem($item)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide);
      return true;
    }
    this.removeFromTempPushed(gridsterItemCollide);
    return false;
  }

  private trySouth(gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem): boolean {
    if (this.inserting ? this.inserting !== 'south' : !this.gridster.$options().pushDirections.south) {
      return false;
    }
    this.addToTempPushed(gridsterItemCollide);
    gridsterItemCollide.$item().y = gridsterItem.$item().y + gridsterItem.$item().rows;
    if (this.push(gridsterItemCollide, this.fromNorth)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide);
      return true;
    } else {
      this.removeFromTempPushed(gridsterItemCollide);
    }
    return false;
  }

  private tryNorth(gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem): boolean {
    if (this.inserting || !this.gridster.$options().pushDirections.north) {
      return false;
    }
    this.addToTempPushed(gridsterItemCollide);
    gridsterItemCollide.$item().y = gridsterItem.$item().y - gridsterItemCollide.$item().rows;
    if (this.push(gridsterItemCollide, this.fromSouth)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide);
      return true;
    } else {
      this.removeFromTempPushed(gridsterItemCollide);
    }
    return false;
  }

  private tryEast(gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem): boolean {
    if (this.inserting ? this.inserting !== 'east' : !this.gridster.$options().pushDirections.east) {
      return false;
    }
    this.addToTempPushed(gridsterItemCollide);
    gridsterItemCollide.$item().x = gridsterItem.$item().x + gridsterItem.$item().cols;
    if (this.push(gridsterItemCollide, this.fromWest)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide);
      return true;
    } else {
      this.removeFromTempPushed(gridsterItemCollide);
    }
    return false;
  }

  private tryWest(gridsterItemCollide: GridsterItem, gridsterItem: GridsterItem): boolean {
    if (this.inserting || !this.gridster.$options().pushDirections.west) {
      return false;
    }
    this.addToTempPushed(gridsterItemCollide);
    gridsterItemCollide.$item().x = gridsterItem.$item().x - gridsterItemCollide.$item().cols;
    if (this.push(gridsterItemCollide, this.fromEast)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide);
      return true;
    } else {
      this.removeFromTempPushed(gridsterItemCollide);
    }
    return false;
  }

  private addToTempPushed(gridsterItem: GridsterItem): void {
    let i = this.pushedItemsTemp.indexOf(gridsterItem);
    if (i === -1) {
      i = this.pushedItemsTemp.push(gridsterItem) - 1;
      this.pushedItemsTempPath[i] = [];
    }
    this.pushedItemsTempPath[i].push({
      x: gridsterItem.$item().x,
      y: gridsterItem.$item().y
    });
  }

  private removeFromTempPushed(gridsterItem: GridsterItem): void {
    const i = this.pushedItemsTemp.indexOf(gridsterItem);
    const tempPosition = this.pushedItemsTempPath[i].pop();
    if (!tempPosition) {
      return;
    }
    gridsterItem.$item().x = tempPosition.x;
    gridsterItem.$item().y = tempPosition.y;
    gridsterItem.setSize();
    if (!this.pushedItemsTempPath[i].length) {
      this.pushedItemsTemp.splice(i, 1);
      this.pushedItemsTempPath.splice(i, 1);
    }
  }

  private addToPushed(gridsterItem: GridsterItem): void {
    if (this.pushedItems.indexOf(gridsterItem) < 0) {
      this.pushedItems.push(gridsterItem);
      this.pushedItemsPath.push([
        { x: gridsterItem.item().x || 0, y: gridsterItem.item().y || 0 },
        { x: gridsterItem.$item().x, y: gridsterItem.$item().y }
      ]);
    } else {
      const i = this.pushedItems.indexOf(gridsterItem);
      this.pushedItemsPath[i].push({
        x: gridsterItem.$item().x,
        y: gridsterItem.$item().y
      });
    }
  }

  private removeFromPushed(i: number): void {
    if (i > -1) {
      this.pushedItems.splice(i, 1);
      this.pushedItemsPath.splice(i, 1);
    }
  }

  private removeFromPushedItem(gridsterItem: GridsterItem): void {
    const i = this.pushedItems.indexOf(gridsterItem);
    if (i > -1) {
      this.pushedItemsPath[i].pop();
      if (this.pushedItemsPath[i].length < 2) {
        this.removeFromPushed(i);
      }
    }
  }

  private checkPushedItem(pushedItem: GridsterItem, i: number): boolean {
    const path = this.pushedItemsPath[i];
    let j = path.length - 2;
    let lastPosition;
    let x;
    let y;
    let change = false;
    for (; j > -1; j--) {
      lastPosition = path[j];
      x = pushedItem.$item().x;
      y = pushedItem.$item().y;
      pushedItem.$item().x = lastPosition.x;
      pushedItem.$item().y = lastPosition.y;
      if (!this.gridster.findItemWithItem(pushedItem.$item())) {
        pushedItem.setSize();
        path.splice(j + 1, path.length - j - 1);
        change = true;
      } else {
        pushedItem.$item().x = x;
        pushedItem.$item().y = y;
      }
    }
    if (path.length < 2) {
      this.removeFromPushed(i);
    }
    return change;
  }
}
