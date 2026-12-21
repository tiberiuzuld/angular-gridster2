import { Gridster } from './gridster';
import type { GridsterItem } from './gridsterItem';
import type { GridsterItemConfig } from './gridsterItemConfig';
import { planPush, PushPiece, PushPlan, PushRect, PushRules, PushWay } from './gridsterPushLayout';

/**
 * What the grid asks of a push, as a drag, a resize or a call of the api goes on: the new one, GridsterPushPlan, and
 * the one before it, GridsterPush
 */
export interface GridsterPusher {
  readonly fromNorth: string;
  readonly fromSouth: string;
  readonly fromEast: string;
  readonly fromWest: string;
  /** the items that move with the moved one, see GridsterItemConfig.group: they keep the places the drag gives them */
  companions: Set<GridsterItem>;
  /** pushes also in a grid without pushItems: a call of the api asks for it */
  forced: boolean;
  /** the app does not hear of each step, see itemPushCallback */
  silent: boolean;
  /**
   * Moves the items out of the way of the moved item where it is now.
   * @param direction where the item comes from, as fromNorth for a move down
   * @param previous where the moved item was: an item it lands on can take those cells when it has no other room
   * @param insert the item is inserted, see Draggable.insertLine: what it lands on moves down or right only
   * @returns whether the items made room
   */
  pushItems(direction: string, disable?: boolean, previous?: { x: number; y: number }, insert?: 'south' | 'east' | null): boolean;
  /** the moved item has the place it keeps for this step: the items go back where they can */
  checkPushBack(): void;
  /** where the items are now, for restore() */
  snapshot(): object;
  /** nothing: the new push leaves nothing half done between two of its calls; see GridsterPush */
  restoreTempItems(): void;
  restore(state: object): void;
  /** all back to their own places */
  restoreItems(): void;
  /** the places they have now are saved */
  setPushedItems(): void;
  destroy(): void;
}

/**
 * An item pushes an item that can be dragged, or that says it can be pushed: an item that cannot be dragged stays in
 * place, unless pushEnabled says otherwise. A grid that turns dragging off still pushes on resize (#507). One that is
 * not rendered yet can only be pushed by the api, which saves its place.
 */
export function canBePushed(item: GridsterItem): boolean {
  if (item.gridster?.dragInProgress && item.gridster.arriving?.includes(item)) {
    return false;
  }
  const $item = item.$item();
  return $item.pushEnabled ?? $item.dragEnabled !== false;
}

type Place = { x: number; y: number; cols: number; rows: number };
/** the last push, see GridsterPushPlan.checkPushBack(): back, when the last step pushed nothing */
type Last = { way: PushWay; insert: 'south' | 'east' | null; back: boolean };

/** see GridsterPushPlan.snapshot() */
type State = {
  places: Map<GridsterItem, Place>;
  seen: Map<GridsterItem, Place>;
  homes: Map<GridsterItem, Place>;
  first: Set<GridsterItem>;
  swapped: Map<GridsterItem, { x: number; y: number }>;
  moved: Set<GridsterItem>;
  last: Last | null;
  planned: string | null;
};

const WAYS: Record<string, PushWay> = { fromNorth: 'down', fromSouth: 'up', fromWest: 'right', fromEast: 'left' };
/** the ways a push tries, the one of the push first: never back where the item came from */
const TRIES: Record<PushWay, PushWay[]> = {
  down: ['down', 'right', 'left'],
  up: ['up', 'right', 'left'],
  right: ['right', 'down', 'up'],
  left: ['left', 'down', 'up']
};
const OPPOSITE: Record<PushWay, PushWay> = { down: 'up', up: 'down', left: 'right', right: 'left' };

function placeOf($item: Place): Place {
  return { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows };
}

function same(a: Place, b: Place): boolean {
  return a.x === b.x && a.y === b.y && a.cols === b.cols && a.rows === b.rows;
}

function overlap(a: Omit<PushRect, 'layer'>, b: Omit<PushRect, 'layer'>): boolean {
  return a.x < b.x + b.cols && a.x + a.cols > b.x && a.y < b.y + b.rows && a.y + a.rows > b.y;
}

/**
 * The push of the grid: at each step the places of all the items are worked out anew from where they were when it
 * started, see planPush(), and the items that are somewhere else are moved there. A place that something else gives
 * an item in the meantime, as a swap or a resize of a pushed item, is its new start.
 */
export class GridsterPushPlan implements GridsterPusher {
  readonly fromSouth = 'fromSouth';
  readonly fromNorth = 'fromNorth';
  readonly fromEast = 'fromEast';
  readonly fromWest = 'fromWest';
  companions = new Set<GridsterItem>();
  forced = false;
  silent = false;
  private gridster: Gridster;
  /** where each item goes back to, and its size there */
  private homes = new Map<GridsterItem, Place>();
  /** where each item was when this push first saw it */
  private readonly starts = new Map<GridsterItem, { x: number; y: number }>();
  /** the items whose home is where they were when this push first saw them */
  private first = new Set<GridsterItem>();
  /** each item as this push last saw it or put it: another place since is from something else */
  private seen = new Map<GridsterItem, Place>();
  /** the items this push has moved */
  private moved = new Set<GridsterItem>();
  /** whether the size of each item is in the limits of the grid, see sizeFits() */
  private readonly sizes = new Map<GridsterItem, { cols: number; rows: number; fits: boolean }>();
  /** the items this push has put somewhere since the last report() */
  private readonly dirty = new Set<GridsterItem>();
  /** where each moved item was last reported to be, see report() */
  private readonly shown = new Map<GridsterItem, { x: number; y: number }>();
  /** where the moved item was when the push started: the items it passed can go into the cells it left */
  private start: { x: number; y: number } | null = null;
  /** the places pushes the other way gave items, see PushPiece.swapped */
  private swapped = new Map<GridsterItem, { x: number; y: number }>();
  /** where the movers were for the places the items have now, see push() */
  private planned: string | null = null;
  /** whether the app was told that a push ran out of tries, see PushRules.gaveUp */
  private limitTold = false;
  /** the items of a swap with swapWhileDragging that are not saved yet, see saveSwap() */
  private unsaved: GridsterItem[] | null = null;
  /** the last push, which checkPushBack() works out again */
  private last: Last | null = null;

  /**
   * @param allowPushBack whether an item the moved item lands on can take the cells it has just left: for a drag
   * @param kind a drag also swaps, see swap; a resize also makes items smaller, see pushResizeItems
   */
  constructor(
    private gridsterItem: GridsterItem,
    private readonly allowPushBack = false,
    private readonly kind: 'drag' | 'resize' | 'other' = 'other'
  ) {
    this.gridster = gridsterItem.gridster;
  }

  destroy(): void {
    this.gridster = this.gridsterItem = null!;
  }

  pushItems(direction: string, disable?: boolean, previous?: { x: number; y: number }, insert: 'south' | 'east' | null = null): boolean {
    const way = insert === 'south' ? 'down' : insert === 'east' ? 'right' : WAYS[direction];
    // where the drag started, or came back into the grid, see forget(): the items it passed can go into the cells it
    // has left since
    this.start ??= previous ?? { x: this.gridsterItem.$item().x, y: this.gridsterItem.$item().y };
    // out of the grid, or of its limits of size: the moved item does not get these cells
    if (!way || this.gridster.checkGridCollision(this.gridsterItem.$item())) {
      // nothing is pushed for this step: checkPushBack() only brings the items back
      if (this.last) {
        this.last = { ...this.last, back: true };
      }
      return false;
    }
    const pushing = ((this.gridster.$options().pushItems || this.forced) && !disable) || !!insert;
    // without pushing, the items only go back: and a drag still swaps, a resize still makes items smaller
    this.last = { way, insert, back: !pushing };
    const done = this.push(this.last, false);
    return pushing && done;
  }

  checkPushBack(): void {
    this.saveSwap();
    if (this.last) {
      this.push(this.last, true);
    } else {
      // nothing pushed since the start, or since what restore() brought back: the app may not know they came back
      this.report();
    }
  }

  restoreTempItems(): void {
    // each push is worked out whole, or not at all
  }

  snapshot(): object {
    // the moved item and the ones that go with it have their places from the drag
    const items = [...this.gridster.grid, ...this.gridster.arriving].filter(item => item !== this.gridsterItem && !this.companions.has(item));
    const places = new Map(items.map(item => [item, placeOf(item.$item())]));
    return {
      places,
      seen: new Map(this.seen),
      homes: new Map(this.homes),
      first: new Set(this.first),
      swapped: new Map(this.swapped),
      moved: new Set(this.moved),
      last: this.last,
      planned: this.planned
    } satisfies State;
  }

  restore(state: object): void {
    const saved = state as State;
    const items = new Set([...this.gridster.grid, ...this.gridster.arriving]);
    for (const [item, place] of saved.places) {
      const $item = item.$item();
      if (items.has(item) && !same($item, place)) {
        Object.assign($item, place);
        item.setSize();
        this.dirty.add(item);
      }
    }
    this.seen = new Map(saved.seen);
    this.homes = new Map(saved.homes);
    this.first = new Set(saved.first);
    this.swapped = new Map(saved.swapped);
    this.moved = new Set(saved.moved);
    // the way of the step before: the refused one is undone, and its swap with it
    this.last = saved.last;
    this.unsaved = null;
    // the places are those of the snapshot: what was worked out for them holds
    this.planned = saved.planned;
  }

  restoreItems(): void {
    const grid = new Set(this.gridster.grid);
    for (const item of this.moved) {
      const $item = item.$item();
      const own = item.item();
      const place = { x: own.x || 0, y: own.y || 0, cols: own.cols || 1, rows: own.rows || 1 };
      if (grid.has(item) && !same($item, place)) {
        Object.assign($item, place);
        item.setSize();
        this.dirty.add(item);
      }
    }
    this.report();
    this.forget();
  }

  setPushedItems(): void {
    const grid = new Set(this.gridster.grid);
    // only those at another place than their own: one that came back has nothing to save
    const moved = [...this.moved].filter(item => {
      const $item = item.$item();
      const own = item.item();
      return grid.has(item) && ($item.x !== own.x || $item.y !== own.y || $item.cols !== own.cols || $item.rows !== own.rows);
    });
    const refused: GridsterItem[] = [];
    for (const item of moved) {
      const $item = item.$item();
      const to = { x: $item.x, y: $item.y };
      item.checkItemChanges($item, item.item());
      if ($item.x !== to.x || $item.y !== to.y) {
        refused.push(item);
      }
      this.dirty.add(item);
    }
    // one the app does not take where it was pushed to goes back to its own place, see checkItemChanges(): where
    // another item is by now, to the next place that is free
    for (const item of refused) {
      if (this.gridster.findItemWithItem(item.$item()) && this.gridster.getNextPossiblePosition(item.$item())) {
        item.checkItemChanges(item.$item(), item.item());
      }
    }
    this.report();
    this.forget();
  }

  private forget(): void {
    this.moved.clear();
    this.dirty.clear();
    this.sizes.clear();
    this.shown.clear();
    this.homes.clear();
    this.first.clear();
    this.starts.clear();
    this.swapped.clear();
    this.seen.clear();
    this.last = null;
    this.unsaved = null;
    this.planned = null;
    this.start = null;
  }

  /**
   * Works out the places of the items for where the moved item is now, and moves them there.
   * @param again for checkPushBack(): nothing to do when nothing has changed since the last time
   */
  private push({ way, insert, back: homeOnly }: Last, again: boolean): boolean {
    const { gridster, gridsterItem } = this;
    const $options = gridster.$options();
    // as checkCollisionTwoItems() reads it
    const layer = (place: { layerIndex?: number }): number =>
      $options.allowMultiLayer ? (place.layerIndex === undefined ? $options.defaultLayerIndex : place.layerIndex) : 0;
    const rect = (item: GridsterItem): PushRect => {
      const $item = item.$item();
      return { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows, layer: layer($item) };
    };
    const guest = gridster.guest && gridster.guest !== gridsterItem ? [gridster.guest] : [];
    const movers = [gridsterItem, ...this.companions, ...guest];
    const places = movers.map(rect);
    // and how many items there are: one the app takes away can make room
    const where = `${JSON.stringify(places)} ${homeOnly} ${gridster.grid.length} ${gridster.arriving.length}`;
    const all = [...gridster.grid, ...gridster.arriving];
    const items: GridsterItem[] = [];
    const $items: GridsterItemConfig[] = [];
    // first only a look at each item, as most steps change nothing: the pieces are made when there is a push to work out
    let changed = false;
    let away = false;
    for (const item of all) {
      if (item === gridsterItem || this.companions.has(item) || item === gridster.guest) {
        continue;
      }
      const $item = item.$item();
      items.push(item);
      $items.push($item);
      const seen = this.seen.get(item);
      if (seen && seen.x === $item.x && seen.y === $item.y) {
        if (seen.cols !== $item.cols || seen.rows !== $item.rows) {
          // only another size, from something else, as resizeNeighbours: the size of its home, which stays
          changed = true;
          this.homes.set(item, { ...this.homes.get(item)!, cols: $item.cols, rows: $item.rows });
          this.seen.set(item, placeOf($item));
        }
      } else {
        changed = true;
        // new to this push, or moved by something else: from here
        this.homes.set(item, placeOf($item));
        if (!seen) {
          this.starts.set(item, { x: $item.x, y: $item.y });
        }
        const start = this.starts.get(item)!;
        if (start.x === $item.x && start.y === $item.y) {
          this.first.add(item);
        } else {
          this.first.delete(item);
        }
        this.seen.set(item, placeOf($item));
      }
      away ||= !same($item, this.homes.get(item)!);
    }
    if (again && !changed && where === this.planned) {
      // the app may not know yet that the items came back, as after restore()
      this.report();
      return true;
    }
    // nothing away from its home, and nothing under the moved items: nothing to work out, as for a drag over free cells
    if (!away && !$items.some($item => places.some(mover => mover.layer === layer($item) && overlap(mover, $item)))) {
      this.planned = where;
      this.report();
      return true;
    }
    // what the places of the items now were worked out for, as long as nothing has moved them since
    const before = changed ? null : this.planned;
    this.planned = null;
    const arriving = gridster.dragInProgress ? new Set(gridster.arriving) : null;
    const line = $options.pushLine && !insert;
    const shrink = this.kind === 'resize' && $options.pushResizeItems;
    const pieces: PushPiece[] = items.map((item, i) => {
      const $item = $items[i];
      const home = this.homes.get(item)!;
      const pushable = !arriving?.has(item) && ($item.pushEnabled ?? $item.dragEnabled !== false) && this.sizeFits(item, home);
      const first = this.first.has(item);
      let follows = false;
      if (line && pushable && first) {
        // not one something made smaller, nor one something else moved, as a swap
        const own = item.item();
        follows = (own.cols === undefined || own.cols === home.cols) && (own.rows === undefined || own.rows === home.rows);
      }
      // one made smaller is worked out from its home and its size there
      const sized = $item.cols === home.cols && $item.rows === home.rows;
      return {
        x: sized ? $item.x : home.x,
        y: sized ? $item.y : home.y,
        cols: home.cols,
        rows: home.rows,
        layer: layer($item),
        home,
        // as the old push: an item that can be resized, and not one that says it is not pushed
        shrinkable: shrink && item.canBeResized() && $item.pushEnabled !== false,
        first,
        swapped: this.swapped.get(item),
        pushable,
        follows
      };
    });
    const directions = $options.pushDirections;
    const allowed: Record<PushWay, boolean> = { down: directions.south, up: directions.north, right: directions.east, left: directions.west };
    const options = gridster.options();
    const moved = gridsterItem.$item();
    let ranOut = false;
    const rules = {
      way,
      ways: homeOnly ? [] : insert ? [way] : TRIES[way].filter(to => allowed[to]),
      // an item knocked aside by a pushed one can also go against the push, as with the old push
      against: homeOnly || insert || !allowed[OPPOSITE[way]] ? undefined : OPPOSITE[way],
      partial: $options.pushBackPartially,
      line,
      shrink,
      sized: (i, place) => !gridster.checkGridCollision({ ...$items[i], ...place }),
      inside: place => place.x >= 0 && place.y >= 0 && place.x + place.cols <= $options.maxCols && place.y + place.rows <= $options.maxRows,
      // a call of the api, once, can look further than a step of a drag, as with the old push
      tries: this.forced ? 4096 : 256,
      gaveUp: () => {
        ranOut = true;
        // once for a drag or resize, as the old push
        if (!this.limitTold) {
          this.limitTold = true;
          console.warn('max iteration reached');
        }
      },
      valid: (i, place) => {
        if (!options.itemValidateCallback) {
          return true;
        }
        const $item = $items[i];
        const from = placeOf($item);
        Object.assign($item, { x: place.x, y: place.y, cols: place.cols, rows: place.rows });
        try {
          return !!options.itemValidateCallback($item);
        } finally {
          Object.assign($item, from);
        }
      }
    };
    let plan = planPush(places, pieces, rules);
    // whether the plan is one of a push the other way, see PushPiece.swapped
    let swaps = false;
    const start = this.start;
    const back = OPPOSITE[way];
    // not when the push ran out of tries: in a full grid that is most steps, and the other way would cost as much again
    if (!plan && !ranOut && start && this.allowPushBack && !insert && !homeOnly && allowed[back]) {
      // no room ahead: the items it passed go the other way, into the cells it has left since the drag started, as
      // in a list, and no further. Without a line: only these change places
      const size = gridsterItem.$item();
      const reach = {
        down: (place: PushRect) => place.y + place.rows <= start.y + size.rows,
        up: (place: PushRect) => place.y >= start.y,
        right: (place: PushRect) => place.x + place.cols <= start.x + size.cols,
        left: (place: PushRect) => place.x >= start.x
      }[back];
      plan = planPush(places, pieces, { ...rules, way: back, ways: [back], against: undefined, line: false, reach });
      swaps = !!plan;
    }
    // last, for a drag with swap: the items it is on change places with it. Not for an insert, which makes room or
    // is not made, see insertLine
    const exchange = plan || insert || this.kind !== 'drag' || !$options.swap ? null : this.swap(items, $items, pieces, places, rules);
    plan ??= exchange?.plan ?? null;

    // the app can take the moved item away in its callback
    if (!plan || !this.gridster || gridsterItem.$item() !== moved) {
      // nothing moved: when the moved item goes back, as a resize does, checkPushBack() has nothing to work out
      this.planned = before;
      return false;
    }
    // an item keeps the mark of a push the other way as long as it stays where that put it, see PushPiece.swapped
    plan?.forEach((to, i) => {
      const item = items[i];
      const mark = this.swapped.get(item);
      const stays = to.x === pieces[i].x && to.y === pieces[i].y;
      if (swaps && !stays) {
        this.swapped.set(item, to);
      } else if (mark && !(stays && mark.x === to.x && mark.y === to.y)) {
        this.swapped.delete(item);
      }
    });
    this.planned = where;
    items.forEach((item, i) => {
      const $item = $items[i];
      const to = { x: plan[i].x, y: plan[i].y, cols: plan[i].cols ?? pieces[i].cols, rows: plan[i].rows ?? pieces[i].rows };
      if (!same($item, to)) {
        Object.assign($item, to);
        item.setSize();
        this.moved.add(item);
        this.dirty.add(item);
        this.seen.set(item, to);
      }
    });
    // saved by checkPushBack(), once the step is kept, see saveSwap()
    this.unsaved = exchange && $options.swapWhileDragging ? exchange.swapped : null;
    this.report();
    return true;
  }

  /**
   * Saves the places of a swap with swapWhileDragging, which are the homes from then on: only for a step that is kept,
   * as a step the drag undoes, see restore(), cannot take back what the app was given.
   */
  private saveSwap(): void {
    const swapped = this.unsaved;
    this.unsaved = null;
    if (!swapped) {
      return;
    }
    const grid = new Set(this.gridster.grid);
    if (!grid.has(this.gridsterItem)) {
      return;
    }
    const moved = this.gridsterItem.$item();
    this.gridsterItem.checkItemChanges(moved, this.gridsterItem.item());
    for (const item of swapped.filter(one => grid.has(one))) {
      item.checkItemChanges(item.$item(), item.item());
      const place = placeOf(item.$item());
      this.homes.set(item, place);
      this.starts.set(item, place);
      this.seen.set(item, place);
      this.first.add(item);
    }
    this.start = { x: moved.x, y: moved.y };
    this.planned = null;
  }

  /**
   * The swap, see swap: the moved item is on an item, which takes the cells it left, each by as many cells the other
   * way; or with swapMultiple on more than one, which all do. Each has to be at its own place, and to be one that can
   * be dragged; the others go back where they can, as for a step that does not push.
   */
  private swap(
    items: GridsterItem[],
    $items: GridsterItemConfig[],
    pieces: PushPiece[],
    movers: PushRect[],
    rules: PushRules
  ): { plan: PushPlan; swapped: GridsterItem[] } | null {
    const { gridster, gridsterItem } = this;
    const $options = gridster.$options();
    const options = gridster.options();
    const moved = gridsterItem.$item();
    const own = gridsterItem.item();
    // as the old swap: the place has to be one the grid and the app take
    if ((options.itemValidateCallback && !options.itemValidateCallback(moved)) || gridster.checkGridCollision(moved)) {
      return null;
    }
    const mover = movers[0];
    const atOwn = (i: number): boolean => $items[i].x === items[i].item().x && $items[i].y === items[i].item().y;
    const canGo = (i: number): boolean => items[i].canBeDragged() && atOwn(i);
    /** the plan with these items at these places, and the others back where they can be */
    const tryPlaces = (to: Map<number, { x: number; y: number }>): PushPlan => {
      const fixed = [...to].map(([i, at]) => ({ ...pieces[i], x: at.x, y: at.y }));
      const ids = [...to.keys()];
      const apart = (place: PushRect, k: number): boolean =>
        [...movers, ...fixed.slice(0, k)].every(other => other.layer !== place.layer || !overlap(other, place));
      if (fixed.some((place, k) => !rules.inside(place) || !apart(place, k) || !rules.valid(ids[k], place))) {
        return null;
      }
      const others = pieces.map((piece, i) => (to.has(i) ? null : piece)).filter(piece => !!piece);
      const settled = planPush([...movers, ...fixed], others, { ...rules, ways: [], line: false, against: undefined });
      if (!settled) {
        return null;
      }
      let k = 0;
      return pieces.map((_, i) => to.get(i) ?? settled[k++]);
    };
    // the one item it is on: with swapWhileDragging, as far as checkCollisionForSwaping() sees it
    // only items of the grid, on the layer of the moved item: not one the app adds during the drag, which the grid
    // neither saves nor puts back
    const arriving = gridster.dragInProgress ? new Set(gridster.arriving) : null;
    const candidates = items.map((_, i) => i).filter(i => pieces[i].layer === mover.layer && !arriving?.has(items[i]));
    const swapping = $options.swapWhileDragging;
    const on = candidates.filter(i =>
      swapping ? Gridster.checkCollisionTwoItemsForSwaping($items[i], moved) : gridster.checkCollisionTwoItems($items[i], moved)
    );
    const one = swapping ? on[on.length - 1] : on[0];
    if (one !== undefined && canGo(one)) {
      const $one = $items[one];
      const to = { x: (own.x ?? 0) - (moved.x - $one.x), y: (own.y ?? 0) - (moved.y - $one.y) };
      let plan = tryPlaces(new Map([[one, to]]));
      // items of different sizes rarely fit that way: the one it lands on takes the moved item's place, when the moved
      // item covers its first cell (#882)
      const differentSize = $one.cols !== moved.cols || $one.rows !== moved.rows;
      const coversOrigin = moved.x <= $one.x && $one.x < moved.x + moved.cols && moved.y <= $one.y && $one.y < moved.y + moved.rows;
      if (!plan && differentSize && coversOrigin) {
        plan = tryPlaces(new Map([[one, { x: own.x ?? 0, y: own.y ?? 0 }]]));
      }
      if (plan) {
        return { plan, swapped: [items[one]] };
      }
    }
    const several = candidates.filter(i => gridster.checkCollisionTwoItems($items[i], moved));
    const dx = (own.x ?? 0) - moved.x;
    const dy = (own.y ?? 0) - moved.y;
    if (!$options.swapMultiple || several.length < 2 || (!dx && !dy) || !several.every(canGo)) {
      return null;
    }
    // each by as many cells as the moved item, the other way, so they keep their arrangement (#689)
    const plan = tryPlaces(new Map(several.map(i => [i, { x: $items[i].x + dx, y: $items[i].y + dy }])));
    return plan ? { plan, swapped: several.map(i => items[i]) } : null;
  }

  /**
   * Whether the size of an item is in the limits of the grid, as minItemCols or maxItemArea: one that is not, as after
   * the app has changed them, is not pushed, as the grid would not take it at any other place. Kept for each size.
   */
  private sizeFits(item: GridsterItem, $item: { cols: number; rows: number }): boolean {
    const known = this.sizes.get(item);
    if (known && known.cols === $item.cols && known.rows === $item.rows) {
      return known.fits;
    }
    const fits = !this.gridster.checkGridCollision({ ...item.$item(), cols: $item.cols, rows: $item.rows, x: 0, y: 0 });
    this.sizes.set(item, { cols: $item.cols, rows: $item.rows, fits });
    return fits;
  }

  /** tells the app about each item that shows at another place since the last report, see GridsterItem.pushed() */
  private report(): void {
    if (!this.gridster || this.silent || !this.dirty.size) {
      return;
    }
    const grid = new Set(this.gridster.grid);
    const moved: [GridsterItem, { x: number; y: number }][] = [];
    for (const item of this.dirty) {
      if (!grid.has(item)) {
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
    this.dirty.clear();
    // the drag runs outside the zone: one change detection for all the items of this step
    if (moved.length) {
      this.gridster.zone.run(() => moved.forEach(([item, place]) => item.pushed(place)));
    }
  }
}
