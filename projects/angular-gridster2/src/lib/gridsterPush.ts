import { Gridster } from './gridster';
import { GridsterItem } from './gridsterItem';

/**
 * A push gives up after this many tries. For each move of the pointer: with 100, most pushes in a full grid of 150
 * items were given up although there was room; from 500 on, one move in a full grid of 1,000 items took longer than a
 * frame, and with pushLine much longer.
 */
const MAX_STEPS = 300;
/** the same for a call of the api, which pushes once */
const MAX_STEPS_FORCED = 1000;

/** see GridsterPush.snapshot() */
export type GridsterPushState = {
  items: GridsterItem[];
  paths: { x: number; y: number; step?: boolean; back?: boolean; went?: boolean }[][];
  followers: Map<GridsterItem, { x: number; y: number }>;
  places: Map<GridsterItem, { x: number; y: number }>;
};

/**
 * Moves the items out of the way of a dragged or resized one.
 * @deprecated for apps: use updateItem(), addItem() or canPlace() of GridsterApi. The grid uses it itself; it will
 *   not be exported anymore in a later major version.
 */
export class GridsterPush {
  public fromSouth = 'fromSouth';
  public fromNorth = 'fromNorth';
  public fromEast = 'fromEast';
  public fromWest = 'fromWest';
  private pushedItems: GridsterItem[] = [];
  private pushedItemsTemp: GridsterItem[] = [];
  private pushedItemsTempPath: { x: number; y: number }[][] = [];
  /**
   * for each pushed item the places it had, from its own to the one it has now. With pushBackPartially also
   * the cells between two of them, marked as a step: places it can go back to, which no push put it at.
   * back marks a place in the cells the moved item left, see tryBack(): no item goes along with it there.
   * went marks the place an item had by going along with a line, see alignLine(): no push put it there
   */
  private pushedItemsPath: { x: number; y: number; step?: boolean; back?: boolean; went?: boolean }[][] = [];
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
  /** the app was told that a push was given up, see push() */
  private limitTold = false;
  /** pushes also in a grid without pushItems: a call of the api asks for it */
  forced = false;
  /** the app does not hear of each step, see itemPushCallback: only of the items that are saved */
  silent = false;
  /** where each pushed item was last reported to be, see report() */
  private readonly shown = new Map<GridsterItem, { x: number; y: number }>();
  private previous?: { x: number; y: number };
  private readonly activePushes = new Set<GridsterItem>();
  /** with pushLine: the items that went along with pushed items, see alignLine() */
  private readonly followers = new Map<GridsterItem, { x: number; y: number }>();
  /**
   * The items that move with the moved one, see GridsterItemConfig.group: the drag gives them their places,
   * and the push leaves them alone. Set by GridsterDraggable for the time of a drag.
   */
  companions = new Set<GridsterItem>();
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
   * With pushLine the items that go along with a pushed item move in checkPushBack(), which is called once the
   * moved item has the place it keeps for this step: call it after this, as for the items that go back.
   * @param insert the item is inserted at its place, see Draggable.insertLine: the items it lands on move
   *   down ('south') or to the end of the row ('east') and no other way, also in a grid that does not push
   */
  pushItems(direction: string, disable?: boolean, previous?: { x: number; y: number }, insert: 'south' | 'east' | null = null): boolean {
    if (((this.gridster.$options().pushItems || this.forced) && !disable) || insert) {
      this.previous = previous;
      this.pushedItemsOrder = [];
      this.iteration = 0;
      this.inserting = insert;
      const pushed = this.gridster.sharePlaces(() => {
        const done = this.push(this.gridsterItem, insert === 'south' ? this.fromNorth : insert === 'east' ? this.fromWest : direction);
        if (!done) {
          this.restoreTempItems();
        }
        return done;
      });
      // the line of pushLine follows in checkPushBack(): only then the moved item has the place it keeps, and
      // the other items of its group theirs
      this.inserting = null;
      this.pushedItemsOrder = [];
      this.pushedItemsTemp = [];
      this.pushedItemsTempPath = [];
      this.report();
      return pushed;
    } else {
      return false;
    }
  }

  /** what the push has done so far, with the places of the items: for restore() */
  snapshot(): GridsterPushState {
    return {
      items: [...this.pushedItems],
      paths: this.pushedItemsPath.map(path => path.map(place => ({ ...place }))),
      followers: new Map([...this.followers].map(([item, place]) => [item, { ...place }])),
      places: new Map(this.gridster.grid.map(item => [item, { x: item.$item().x, y: item.$item().y }]))
    };
  }

  /**
   * Undoes the pushes since a snapshot, for a step of a drag that did not give the moved item the cells it
   * asked for: the items this push moved are where they were then
   */
  restore(state: GridsterPushState): void {
    for (const item of new Set([...this.pushedItems, ...this.followers.keys(), ...state.items, ...state.followers.keys()])) {
      const place = state.places.get(item);
      const $item = item.$item();
      if (place && this.gridster.grid.includes(item) && ($item.x !== place.x || $item.y !== place.y)) {
        $item.x = place.x;
        $item.y = place.y;
        item.setSize();
      }
    }
    this.pushedItems = [...state.items];
    this.pushedItemsPath = state.paths.map(path => path.map(place => ({ ...place })));
    this.followers.clear();
    state.followers.forEach((place, item) => this.followers.set(item, { ...place }));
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
    for (const follower of this.followers.keys()) {
      if (this.gridster.grid.includes(follower)) {
        follower.$item().x = follower.item().x || 0;
        follower.$item().y = follower.item().y || 0;
        follower.setSize();
      }
    }
    this.pushedItems = [];
    this.pushedItemsPath = [];
    this.followers.clear();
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
    const followers = [...this.followers.keys()].filter(item => !this.pushedItems.includes(item) && this.gridster.grid.includes(item));
    // one that the grid or the app does not take where it went goes to its own place, and so do the ones in
    // its way there: none is saved on another
    for (let round = 0, back = true; back && round <= followers.length; round++) {
      back = false;
      for (const follower of followers) {
        const $item = follower.$item();
        const own = { x: follower.item().x || 0, y: follower.item().y || 0 };
        const away = $item.x !== own.x || $item.y !== own.y;
        const onOther = (): boolean => followers.some(other => other !== follower && this.gridster.checkCollisionTwoItems(other.$item(), $item));
        if (away && (this.gridster.checkCollision($item) || onOther())) {
          $item.x = own.x;
          $item.y = own.y;
          // its own place can be taken by now, by a pushed item: then the next place that is free
          // (the others that went along are sent back in turn, below)
          const taken = this.gridster.grid.some(
            other => other !== follower && !followers.includes(other) && this.gridster.checkCollisionTwoItems(other.$item(), $item)
          );
          if (taken) {
            this.gridster.getNextPossiblePosition($item);
          }
          follower.setSize();
          back = true;
        } else if (!away && onOther()) {
          // one that is on the place another has gone back to
          for (const other of followers) {
            if (other !== follower && this.gridster.checkCollisionTwoItems(other.$item(), $item)) {
              other.$item().x = other.item().x || 0;
              other.$item().y = other.item().y || 0;
              other.setSize();
              back = true;
            }
          }
        }
      }
    }
    for (const follower of followers) {
      follower.checkItemChanges(follower.$item(), follower.item());
    }
    // an item that the app does not take where it was pushed to is sent back to its own place, see
    // GridsterItem.checkItemChanges(): where another item is by now, it gets the next place that is free
    for (const item of [...this.pushedItems, ...followers]) {
      if (this.gridster.grid.includes(item) && this.gridster.findItemWithItem(item.$item()) && this.gridster.getNextPossiblePosition(item.$item())) {
        item.checkItemChanges(item.$item(), item.item());
      }
    }
    // an item the drop sends back, as one its new place is not valid for
    this.report();
    this.pushedItems = [];
    this.pushedItemsPath = [];
    this.followers.clear();
    this.shown.clear();
  }

  checkPushBack(): void {
    if (!this.pushedItems.length && !this.followers.size) {
      // nothing is away from its place, but the app may not know yet that the last one came back
      this.report();
      return;
    }
    this.gridster.sharePlaces(() => {
      let lineRounds = 0;
      // the items that went along come back with the pushed ones, which can make room for more
      while (this.goBack() || this.homeTogether() || (this.alignLine() && lineRounds++ < 100));
    });
    this.report();
  }

  /** each pushed item goes back along its way as far as there is room; whether one did */
  private goBack(): boolean {
    let change = false;
    for (let i = this.pushedItems.length - 1; i > -1; i--) {
      if (this.checkPushedItem(this.pushedItems[i], i)) {
        change = true;
      }
    }
    return change;
  }

  /**
   * Pushed items that are on the own places of each other, in a ring, cannot go back one by one: each finds
   * its place taken. All that can go to their own places at the same time do.
   * @returns whether an item went back
   */
  private homeTogether(): boolean {
    const gridster = this.gridster;
    let home = this.pushedItems.filter(item => gridster.grid.includes(item));
    if (home.length < 2) {
      return false;
    }
    const now = new Map(home.map(item => [item, { x: item.$item().x, y: item.$item().y }]));
    const place = (item: GridsterItem, to: { x: number; y: number }): void => {
      item.$item().x = to.x;
      item.$item().y = to.y;
    };
    // all at their own places; then, round by round, the ones that are on another item go back where they were
    home.forEach(item => place(item, this.pushedItemsPath[this.pushedItems.indexOf(item)][0]));
    for (let blocked = true; blocked && home.length;) {
      const stay = home.filter(item => gridster.findItemWithItem(item.$item()));
      blocked = stay.length > 0;
      stay.forEach(item => place(item, now.get(item)!));
      home = home.filter(item => !stay.includes(item));
    }
    for (const item of home) {
      item.setSize();
      this.removeFromPushed(this.pushedItems.indexOf(item));
    }
    return home.length > 0;
  }

  /**
   * An item pushes an item that can be dragged, or that says it can be pushed: an item that cannot be dragged
   * stays in place, unless pushEnabled says otherwise. A grid that turns dragging off still pushes on resize (#507)
   */
  static canBePushed(item: GridsterItem): boolean {
    // one that is not rendered yet can only be pushed by the api, which saves its place
    if (item.gridster?.dragInProgress && item.gridster.arriving?.includes(item)) {
      return false;
    }
    const $item = item.$item();
    return $item.pushEnabled ?? $item.dragEnabled !== false;
  }

  /** tells the app about each item that shows at another place since the last report, see GridsterItem.pushed() */
  private report(): void {
    if (!this.gridster || this.silent) {
      return;
    }
    const moved: [GridsterItem, { x: number; y: number }][] = [];
    for (const item of new Set([...this.pushedItems, ...this.followers.keys(), ...this.shown.keys()])) {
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

  /** whether the app does not allow the place an item has now, see itemValidateCallback */
  private refused(item: GridsterItem): boolean {
    const options = this.gridster.options();
    return !!options.itemValidateCallback && !options.itemValidateCallback(item.$item());
  }

  private push(gridsterItem: GridsterItem, direction: string): boolean {
    if (this.iteration > (this.forced ? MAX_STEPS_FORCED : MAX_STEPS)) {
      // once for a drag or resize: in a full grid every move of the pointer can end here, and each one tries
      // many ways to push
      if (!this.limitTold) {
        this.limitTold = true;
        console.warn('max iteration reached');
      }
      return false;
    }
    if (this.gridster.checkGridCollision(gridsterItem.$item())) {
      return false;
    }
    // an item is not pushed to a place the app does not allow: the push goes another way, or not at all
    if (gridsterItem !== this.gridsterItem && this.refused(gridsterItem)) {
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
      // nor are the items that move with a dragged one pushed, see companions: they have the places the drag
      // gives them
      const companion = this.companions.has(itemCollision);
      // and an item of another grid that is over this one has its place from its own drag
      const guest = itemCollision === this.gridster.guest;
      if (this.activePushes.has(itemCollision) || companion || guest || !GridsterPush.canBePushed(itemCollision)) {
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
    if (intoLeftCells && !this.gridster.checkGridCollision($item) && !this.refused(gridsterItemCollide) && !this.gridster.findItemWithItem($item)) {
      gridsterItemCollide.setSize();
      this.addToPushed(gridsterItemCollide, true);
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

  private addToPushed(gridsterItem: GridsterItem, back = false): void {
    let i = this.pushedItems.indexOf(gridsterItem);
    if (i < 0) {
      i = this.pushedItems.push(gridsterItem) - 1;
      const own = { x: gridsterItem.item().x || 0, y: gridsterItem.item().y || 0 };
      // one that went along with a line was pushed from there, see alignLine()
      const went = this.followers.get(gridsterItem);
      this.pushedItemsPath.push(went && (went.x !== own.x || went.y !== own.y) ? [own, { ...went, went: true }] : [own]);
    }
    const path = this.pushedItemsPath[i];
    const place = { x: gridsterItem.$item().x, y: gridsterItem.$item().y };
    if (this.gridster.$options().pushBackPartially) {
      // each cell on the way: the item goes back as far as there is room, see checkPushedItem (#432)
      const last = path[path.length - 1];
      let { x, y } = last;
      while (x !== place.x || y !== place.y) {
        if (x !== place.x) {
          x += Math.sign(place.x - x);
        } else {
          y += Math.sign(place.y - y);
        }
        if (x !== place.x || y !== place.y) {
          path.push(back ? { x, y, step: true, back } : { x, y, step: true });
        }
      }
    }
    path.push(back ? { ...place, back } : place);
  }

  /**
   * With pushLine: the items further along the way of a pushed item are moved the same way by as many cells,
   * so they keep their place beside it, as with a row or a column added there (#635). Worked out anew from
   * where the pushed items are now, so these items also come back with them. Each as it can: one that cannot
   * be pushed, or has no room, stays where it is. So does one whose own place the moved item has taken since:
   * it is out of its way, as an item it pushed aside, and a drop saves it there.
   * @returns whether an item got another place
   */
  private alignLine(): boolean {
    const gridster = this.gridster;
    if (!gridster.$options().pushLine && !this.followers.size) {
      return false;
    }
    const on = gridster.$options().pushLine && !this.inserting;
    const layer = (item: GridsterItem): number => item.$item().layerIndex ?? gridster.$options().defaultLayerIndex;
    const leaders = on
      ? this.pushedItems.filter((item, i) => {
          const path = this.pushedItemsPath[i];
          return !path[path.length - 1].back && gridster.grid.includes(item);
        })
      : [];
    const wanted = new Map<GridsterItem, { x: number; y: number }>();
    for (const item of gridster.grid) {
      const own = item.item();
      if (item === this.gridsterItem || this.companions.has(item) || this.pushedItems.includes(item) || !GridsterPush.canBePushed(item)) {
        continue;
      }
      const place = { x: own.x || 0, y: own.y || 0 };
      const $item = item.$item();
      // not one that a resize has made smaller: GridsterPushResize has its place
      if ((own.cols !== undefined && own.cols !== $item.cols) || (own.rows !== undefined && own.rows !== $item.rows)) {
        continue;
      }
      if ($item.x === place.x && $item.y === place.y) {
        // at its own place: where it went before does not count anymore
        this.followers.delete(item);
      }
      // only one that is where this left it, or at its own place, as one that was pushed since and came back:
      // another place is from something else, as a swap
      const last = this.followers.get(item) ?? place;
      if (($item.x !== last.x || $item.y !== last.y) && ($item.x !== place.x || $item.y !== place.y)) {
        this.followers.delete(item);
        continue;
      }
      const by = { x: 0, y: 0 };
      for (const leader of leaders) {
        if (gridster.$options().allowMultiLayer && layer(leader) !== layer(item)) {
          continue;
        }
        const from = { x: leader.item().x || 0, y: leader.item().y || 0 };
        const $leader = leader.$item();
        const dx = $leader.x - from.x;
        const dy = $leader.y - from.y;
        // from where the pushed item started on, the way it went
        const beyondX = dx > 0 ? place.x >= from.x : dx < 0 && place.x + $item.cols <= from.x + $leader.cols;
        const beyondY = dy > 0 ? place.y >= from.y : dy < 0 && place.y + $item.rows <= from.y + $leader.rows;
        if (beyondX && Math.abs(dx) > Math.abs(by.x)) {
          by.x = dx;
        }
        if (beyondY && Math.abs(dy) > Math.abs(by.y)) {
          by.y = dy;
        }
      }
      if (by.x || by.y || this.followers.has(item)) {
        wanted.set(item, { x: place.x + by.x, y: place.y + by.y });
      }
    }
    // each towards its place cell by cell, as far as the cells are free: it does not jump over an item that
    // stays. One that waits for another to make room goes on in a later round
    let changed = false;
    const options = gridster.options();
    const free = ($item: ReturnType<GridsterItem['$item']>, x: number, y: number): boolean => {
      const from = { x: $item.x, y: $item.y };
      $item.x = x;
      $item.y = y;
      // not onto the own place of a pushed item either: that one could not come back, and the two would wait
      // for each other
      const held = this.pushedItems.some(pushed => {
        // not one the app took away during the drag, and not one of another layer, which shares cells
        if (
          !gridster.grid.includes(pushed) ||
          (gridster.$options().allowMultiLayer && layer(pushed) !== ($item.layerIndex ?? gridster.$options().defaultLayerIndex))
        ) {
          return false;
        }
        const own = pushed.item();
        const cells = { x: own.x || 0, y: own.y || 0, cols: pushed.$item().cols, rows: pushed.$item().rows };
        return $item.x < cells.x + cells.cols && $item.x + $item.cols > cells.x && $item.y < cells.y + cells.rows && $item.y + $item.rows > cells.y;
      });
      if (held || gridster.checkGridCollision($item) || gridster.findItemWithItem($item)) {
        $item.x = from.x;
        $item.y = from.y;
        return false;
      }
      return true;
    };
    for (let round = 0, moved = true; moved && round <= wanted.size; round++) {
      moved = false;
      for (const [item, place] of wanted) {
        const $item = item.$item();
        const own = item.item();
        // home is home: straight to its own place when that is free, whatever is on the way
        let went =
          place.x === (own.x || 0) && place.y === (own.y || 0) && ($item.x !== place.x || $item.y !== place.y) && free($item, place.x, place.y);
        const trail = [{ x: $item.x, y: $item.y }];
        while ($item.x !== place.x || $item.y !== place.y) {
          const stepX = $item.x !== place.x && free($item, $item.x + Math.sign(place.x - $item.x), $item.y);
          if (!stepX && !($item.y !== place.y && free($item, $item.x, $item.y + Math.sign(place.y - $item.y)))) {
            break;
          }
          trail.push({ x: $item.x, y: $item.y });
          went = true;
        }
        // it stops at a place the app allows, see itemValidateCallback: over the others it only passes
        while (trail.length > 1 && options.itemValidateCallback && !options.itemValidateCallback($item)) {
          trail.pop();
          const back = trail[trail.length - 1];
          $item.x = back.x;
          $item.y = back.y;
          went = trail.length > 1;
        }
        if (went) {
          item.setSize();
          this.followers.set(item, { x: $item.x, y: $item.y });
          moved = changed = true;
        }
      }
    }
    return changed;
  }

  private removeFromPushed(i: number): void {
    if (i > -1) {
      this.pushedItems.splice(i, 1);
      this.pushedItemsPath.splice(i, 1);
    }
  }

  /** whether a path has no place left that a push put the item at: it is at its own, or where it went along to */
  private notPushed(path: { went?: boolean }[]): boolean {
    return path.length < 2 || (path.length === 2 && !!path[1].went);
  }

  private removeFromPushedItem(gridsterItem: GridsterItem): void {
    const i = this.pushedItems.indexOf(gridsterItem);
    if (i > -1) {
      const path = this.pushedItemsPath[i];
      path.pop();
      // with the cells on the way to it
      while (path.length && path[path.length - 1].step) {
        path.pop();
      }
      if (this.notPushed(path)) {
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
      // a cell on the way back, see pushBackPartially, is one the app has not seen the item at
      if (!this.gridster.findItemWithItem(pushedItem.$item()) && !(lastPosition.step && this.refused(pushedItem))) {
        pushedItem.setSize();
        path.splice(j + 1, path.length - j - 1);
        // the place it has now
        delete path[j].step;
        change = true;
      } else {
        pushedItem.$item().x = x;
        pushedItem.$item().y = y;
      }
    }
    if (this.notPushed(path)) {
      this.removeFromPushed(i);
    }
    return change;
  }
}
