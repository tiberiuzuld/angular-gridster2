import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';
import { GridsterPush } from '../gridsterPush';
import { createPush } from '../gridsterPushing';
import { planPush, PushPiece, PushRect, PushRules } from '../gridsterPushLayout';
import { GridsterPushPlan } from '../gridsterPushPlan';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options">
    @for (item of items; track item) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class PlanGrid {
  options: GridsterConfig = {};
  items: GridsterItemConfig[] = [];
}

const tile = (x: number, y: number, cols = 1, rows = 1, more: Partial<GridsterItemConfig> = {}): GridsterItemConfig => ({
  x,
  y,
  cols,
  rows,
  ...more
});

function make(items: GridsterItemConfig[], options: GridsterConfig = {}): Gridster {
  const fixture = TestBed.createComponent(PlanGrid);
  fixture.componentInstance.items = items;
  fixture.componentInstance.options = {
    gridType: GridType.Fixed,
    fixedColWidth: 50,
    fixedRowHeight: 50,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 6,
    maxCols: 6,
    minRows: 6,
    maxRows: 6,
    pushItems: true,
    disableWarnings: true,
    newPush: true,
    ...options
  };
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  return grid;
}

const places = (grid: Gridster): string => grid.grid.map(item => `${item.$item().x},${item.$item().y}`).join(' ');
const overlaps = (grid: Gridster): boolean => grid.grid.some(item => !!grid.findItemWithItem(item.$item()));

describe('the push, worked out from the places', () => {
  it('is the push of newPush, and the one before it is the push of the grid', () => {
    let grid = make([tile(0, 0)]);
    expect(createPush(grid.grid[0])).toBeInstanceOf(GridsterPushPlan);
    grid = make([tile(0, 0)], { newPush: false });
    expect(createPush(grid.grid[0])).toBeInstanceOf(GridsterPush);
  });

  it('finds room past the limit of the old push: an item grows in a full grid of 150 items with room below', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let seed = 4242;
    const next = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let run = 0; run < 4; run++) {
      const items: GridsterItemConfig[] = [];
      const taken = new Set<string>();
      for (let y = 0; items.length < 150; y++) {
        for (let x = 0; x < 12 && items.length < 150; x++) {
          if (taken.has(`${x},${y}`)) {
            continue;
          }
          let cols = 1 + Math.floor(next() * 3);
          const rows = 1 + Math.floor(next() * 3);
          for (let c = 1; c < cols; c++) {
            if (x + c > 11 || taken.has(`${x + c},${y}`)) {
              cols = c;
            }
          }
          for (let c = 0; c < cols; c++) {
            for (let r = 0; r < rows; r++) {
              taken.add(`${x + c},${y + r}`);
            }
          }
          items.push(tile(x, y, cols, rows));
        }
      }
      const grid = make(items, { minCols: 12, maxCols: 12, maxRows: 1000 });
      const item = grid.grid[Math.floor(next() * 100)];
      item.$item().cols = Math.min(item.$item().cols + 1, 12 - item.$item().x);
      item.$item().rows += 1;
      expect(createPush(item).pushItems('fromNorth')).toBe(true);
      expect(overlaps(grid)).toBe(false);
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  }, 30_000);

  it('brings every item home when the moved item goes back', () => {
    const grid = make([tile(0, 0), tile(0, 1), tile(1, 1), tile(0, 2, 2)]);
    const [moved] = grid.grid;
    const push = createPush(moved, true);
    moved.$item().y = 1;
    expect(push.pushItems(push.fromNorth)).toBe(true);
    expect(places(grid)).toBe('0,1 0,2 1,1 0,3');
    moved.$item().y = 0;
    push.pushItems(push.fromSouth);
    expect(places(grid)).toBe('0,0 0,1 1,1 0,2');
  });

  it('leaves alone two items that the app put on each other', () => {
    const grid = make([tile(4, 4), tile(0, 0, 2, 2), tile(3, 0)]);
    const [moved] = grid.grid;
    // as an app can give them, which the grid only sees at the next layout
    Object.assign(grid.grid[2].$item(), { x: 1, y: 1 });
    const push = createPush(moved, true);
    moved.$item().x = 3;
    expect(push.pushItems(push.fromEast)).toBe(true);
    expect(places(grid)).toBe('3,4 0,0 1,1');
  });

  it('does not push an item of another layer', () => {
    const grid = make([tile(0, 0), tile(0, 1, 1, 1, { layerIndex: 1 })], { allowMultiLayer: true });
    const [moved] = grid.grid;
    moved.$item().y = 1;
    const push = createPush(moved, true);
    expect(push.pushItems(push.fromNorth)).toBe(true);
    expect(places(grid)).toBe('0,1 0,1');
  });

  it('fails when the moved item lands on an item that cannot be pushed, and moves nothing', () => {
    const grid = make([tile(0, 0), tile(0, 1, 1, 1, { pushEnabled: false }), tile(1, 0)]);
    const [moved] = grid.grid;
    moved.$item().y = 1;
    const push = createPush(moved, true);
    expect(push.pushItems(push.fromNorth)).toBe(false);
    expect(places(grid)).toBe('0,1 0,1 1,0');
  });

  it('undoes a step with restore(), and saves the places with setPushedItems()', () => {
    const items = [tile(0, 0), tile(0, 1)];
    const grid = make(items);
    const [moved] = grid.grid;
    const push = createPush(moved, true);
    const before = push.snapshot();
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    expect(places(grid)).toBe('0,1 0,2');
    push.restore(before);
    // the moved item is the drag's to place
    expect(places(grid)).toBe('0,1 0,1');
    moved.$item().y = 0;
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    moved.checkItemChanges(moved.$item(), moved.item());
    push.setPushedItems();
    expect(items.map(item => `${item.x},${item.y}`)).toEqual(['0,1', '0,2']);
  });
});

describe('the push, in what the review found', () => {
  it('pushes in a grid with an item at a place the app no longer allows', () => {
    const valid = vi.fn((item: GridsterItemConfig) => item.x < 5);
    const grid = make([tile(0, 0), tile(0, 1), tile(4, 5)], { itemValidateCallback: valid });
    const [moved] = grid.grid;
    // as an app can change its mind
    grid.grid[2].$item().x = 5;
    moved.$item().y = 1;
    valid.mockClear();
    const push = createPush(moved, true);
    expect(push.pushItems(push.fromNorth)).toBe(true);
    expect(places(grid)).toBe('0,1 0,2 5,5');
    // only for the place it is pushed to
    expect(valid).toHaveBeenCalledTimes(1);
  });

  it('tells the app that the items came back after a step is undone', () => {
    const itemPushCallback = vi.fn();
    const grid = make([tile(0, 0), tile(0, 1)], { itemPushCallback });
    const [moved, below] = grid.grid;
    const push = createPush(moved, true);
    const before = push.snapshot();
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    moved.$item().y = 0;
    push.restore(before);
    push.checkPushBack();
    expect(itemPushCallback.mock.calls.map(call => [call[0], call[2]])).toEqual([
      [below.item(), { x: 0, y: 2 }],
      [below.item(), { x: 0, y: 1 }]
    ]);
  });

  it('brings an item that a resize made smaller home', () => {
    const grid = make([tile(0, 0), tile(1, 0, 2, 1)]);
    const [resized, beside] = grid.grid;
    const push = createPush(resized);
    resized.$item().cols = 2;
    push.pushItems(push.fromWest);
    expect(places(grid)).toBe('0,0 2,0');
    // as GridsterPushResize can make it smaller where it is
    beside.$item().cols = 1;
    resized.$item().cols = 1;
    push.checkPushBack();
    expect(places(grid)).toBe('0,0 1,0');
  });

  it('after an undone step, goes on the way of the step before it', () => {
    const grid = make([tile(0, 0), tile(0, 1), tile(1, 2, 1, 1, { pushEnabled: false })]);
    const [moved] = grid.grid;
    const push = createPush(moved, true);
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    expect(places(grid)).toBe('0,1 0,2 1,2');
    const before = push.snapshot();
    // a step right onto the item that stays is refused, and undone
    moved.$item().x = 1;
    moved.$item().y = 2;
    push.pushItems(push.fromWest);
    moved.$item().x = 0;
    moved.$item().y = 1;
    push.restore(before);
    push.checkPushBack();
    expect(places(grid)).toBe('0,1 0,2 1,2');
  });

  it('puts an item with a layerIndex of null on its own layer, as the grid does', () => {
    const grid = make([tile(0, 0), tile(0, 1, 1, 1, { layerIndex: null as unknown as number })], { allowMultiLayer: true });
    const [moved] = grid.grid;
    moved.$item().y = 1;
    const push = createPush(moved, true);
    push.pushItems(push.fromNorth);
    expect(places(grid)).toBe('0,1 0,1');
  });

  it('pushes nothing for a moved item out of the limits of size, as the old push', () => {
    const itemPushCallback = vi.fn();
    const grid = make([tile(0, 0), tile(1, 0)], { itemPushCallback, maxItemCols: 1 });
    const [resized] = grid.grid;
    const push = createPush(resized);
    resized.$item().cols = 2;
    expect(push.pushItems(push.fromWest)).toBe(false);
    expect(places(grid)).toBe('0,0 1,0');
    expect(itemPushCallback).not.toHaveBeenCalled();
  });

  it('does not push an item whose size is out of the limits, as after the app changed them', () => {
    const grid = make([tile(0, 0), tile(0, 1)], { maxItemCols: 1 });
    const [moved, wide] = grid.grid;
    // as an app can do to an item
    wide.$item().cols = 2;
    moved.$item().y = 1;
    const push = createPush(moved, true);
    push.pushItems(push.fromNorth);
    expect(wide.$item().y).toBe(1);
  });

  it('brings the items back without pushing them, once pushing is turned off in a drag', () => {
    const grid = make([tile(0, 0), tile(0, 1), tile(1, 1)]);
    const [moved, below, beside] = grid.grid;
    const push = createPush(moved, true);
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    expect(places(grid)).toBe('0,1 0,2 1,1');
    // the next step, onto the item beside, with pushing off
    moved.$item().x = 1;
    expect(push.pushItems(push.fromWest, true)).toBe(false);
    push.checkPushBack();
    // the item beside is not pushed: there is no room for the moved item, and what the push did stays as it was
    expect(places(grid)).toBe('1,1 0,2 1,1');
    expect(below).toBeTruthy();
    expect(beside.$item()).toMatchObject({ x: 1, y: 1 });
  });

  it('brings a pushed item back when the app takes away the item in its way', () => {
    const grid = make([tile(0, 0), tile(0, 1), tile(0, 2)]);
    const [moved, below] = grid.grid;
    const push = createPush(moved, true);
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    expect(places(grid)).toBe('0,1 0,2 0,3');
    moved.$item().y = 0;
    push.checkPushBack();
    expect(below.$item().y).toBe(1);
    moved.$item().y = 1;
    push.pushItems(push.fromNorth);
    // the app takes the item at the bottom away; the moved item stays at the cell of the item below
    grid.grid.splice(2, 1);
    push.checkPushBack();
    expect(below.$item().y).toBe(2);
  });

  it('works nothing out again for a resize that gets no room and goes back', () => {
    // the app is asked about each place a plan tries: none, when there is no plan to work out
    const valid = vi.fn(() => true);
    const grid = make([tile(0, 0), tile(0, 1), tile(0, 2)], {
      itemValidateCallback: valid,
      pushDirections: { north: false, east: false, south: true, west: false }
    });
    const [resized] = grid.grid;
    const push = createPush(resized);
    resized.$item().rows = 2;
    expect(push.pushItems(push.fromNorth)).toBe(true);
    expect(places(grid)).toBe('0,0 0,2 0,3');
    // too tall for the column: no room, and the resize goes back to 2 rows
    resized.$item().rows = 5;
    expect(push.pushItems(push.fromNorth)).toBe(false);
    resized.$item().rows = 2;
    valid.mockClear();
    push.checkPushBack();
    expect(valid).not.toHaveBeenCalled();
    expect(places(grid)).toBe('0,0 0,2 0,3');
  });
});

describe('the swap of the plan', () => {
  it('does not swap for an insert that has no room, see insertLine', () => {
    // a full column: the insert at the top of the second item has no room to push it down
    const grid = make([tile(1, 0), tile(0, 0, 1, 6)], { pushItems: true, swap: true, draggable: { enabled: true } });
    const [dragged, full] = grid.grid;
    const push = createPush(dragged, true, 'drag');
    dragged.$item().x = 0;
    expect(push.pushItems('', false, undefined, 'south')).toBe(false);
    expect(full.$item()).toMatchObject({ x: 0, y: 0 });
  });

  it('does not swap with an item on another layer, with swapWhileDragging', () => {
    // one of its layer and one of another under it: it swaps with the one of its layer
    const grid = make([tile(1, 0, 1, 1, { layerIndex: 1 }), tile(0, 0, 1, 1, { layerIndex: 1 }), tile(0, 0, 1, 1, { layerIndex: 2 })], {
      pushItems: false,
      swap: true,
      swapWhileDragging: true,
      allowMultiLayer: true,
      draggable: { enabled: true }
    });
    const [dragged, same, other] = grid.grid;
    const push = createPush(dragged, true, 'drag');
    dragged.$item().x = 0;
    push.pushItems(push.fromEast);
    push.checkPushBack();
    expect(same.item()).toMatchObject({ x: 1, y: 0 });
    expect(other.$item()).toMatchObject({ x: 0, y: 0 });
    expect(other.item()).toMatchObject({ x: 0, y: 0 });
  });

  it('does not swap with an item the app adds during the drag, which the grid does not save', () => {
    const grid = make([tile(0, 0), tile(1, 0)], { pushItems: false, swap: true, draggable: { enabled: true } });
    const [dragged, other] = grid.grid;
    // as an item the app adds while the drag goes on: it waits in arriving until the drop
    grid.grid.splice(1, 1);
    grid.arriving.push(other);
    grid.dragInProgress = true;
    const push = createPush(dragged, true, 'drag');
    dragged.$item().x = 1;
    push.pushItems(push.fromWest);
    push.checkPushBack();
    expect(other.$item()).toMatchObject({ x: 1, y: 0 });
  });

  it('saves a swap with swapWhileDragging only for a step that is kept, not one the drag undoes', () => {
    const grid = make([tile(0, 0), tile(1, 0)], { pushItems: false, swap: true, swapWhileDragging: true, draggable: { enabled: true } });
    const [dragged, other] = grid.grid;
    const push = createPush(dragged, true, 'drag');
    const before = push.snapshot();
    dragged.$item().x = 1;
    push.pushItems(push.fromWest);
    expect(other.$item()).toMatchObject({ x: 0, y: 0 });
    // the step is undone, as when the group of the dragged item has no room
    push.restore(before);
    dragged.$item().x = 0;
    push.checkPushBack();
    expect(other.item()).toMatchObject({ x: 1, y: 0 });
    expect(dragged.item()).toMatchObject({ x: 0, y: 0 });
    expect(other.$item()).toMatchObject({ x: 1, y: 0 });

    // and kept: both are saved at once
    dragged.$item().x = 1;
    push.pushItems(push.fromWest);
    push.checkPushBack();
    expect(other.item()).toMatchObject({ x: 0, y: 0 });
    expect(dragged.item()).toMatchObject({ x: 1, y: 0 });
  });
});

describe('the push of a resize with pushResizeItems, in the plan', () => {
  it('makes the item it grows onto smaller, and gives it its size back as it goes back', () => {
    const grid = make([tile(0, 0), tile(1, 0, 3, 1)], { pushItems: false, pushResizeItems: true, resizable: { enabled: true } });
    const [resized, beside] = grid.grid;
    const push = createPush(resized, false, 'resize');
    resized.$item().cols = 3;
    push.pushItems(push.fromWest);
    expect(beside.$item()).toMatchObject({ x: 3, cols: 1 });
    resized.$item().cols = 2;
    push.checkPushBack();
    expect(beside.$item()).toMatchObject({ x: 2, cols: 2 });
    resized.$item().cols = 1;
    push.checkPushBack();
    expect(beside.$item()).toMatchObject({ x: 1, cols: 3 });
  });

  it('pushes the item when it cannot be smaller, and makes it smaller before it pushes it', () => {
    const grid = make([tile(0, 0), tile(1, 0, 2, 1, { minItemCols: 2 }), tile(1, 1, 2, 1)], {
      pushResizeItems: true,
      resizable: { enabled: true }
    });
    const [resized, firm, soft] = grid.grid;
    const push = createPush(resized, false, 'resize');
    resized.$item().rows = 2;
    resized.$item().cols = 2;
    push.pushItems(push.fromWest);
    // the one of 2 columns at least is pushed on; the other is made 1 column, off the resized one
    expect(firm.$item()).toMatchObject({ cols: 2 });
    expect(firm.$item().x).not.toBe(1);
    expect(soft.$item()).toMatchObject({ x: 2, cols: 1 });
    expect(overlaps(grid)).toBe(false);
  });

  it('saves the size an item was made at the end, and its own size back when the resize is undone', () => {
    const grid = make([tile(0, 0), tile(1, 0, 3, 1)], { pushItems: false, pushResizeItems: true, resizable: { enabled: true } });
    const [resized, beside] = grid.grid;
    let push = createPush(resized, false, 'resize');
    resized.$item().cols = 2;
    push.pushItems(push.fromWest);
    push.restoreItems();
    expect(beside.$item()).toMatchObject({ x: 1, cols: 3 });
    resized.$item().cols = 1;
    push = createPush(resized, false, 'resize');
    resized.$item().cols = 2;
    push.pushItems(push.fromWest);
    resized.checkItemChanges(resized.$item(), resized.item());
    push.setPushedItems();
    expect(beside.item()).toMatchObject({ x: 2, cols: 2 });
  });
});

describe('planPush', () => {
  const rules = (more: Partial<PushRules> = {}): PushRules => ({
    way: 'down',
    ways: ['down', 'right', 'left'],
    partial: false,
    line: false,
    inside: place => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 4 && place.y + place.rows <= 4,
    valid: () => true,
    ...more
  });
  const piece = (x: number, y: number, more: Partial<PushPiece> = {}): PushPiece => ({
    x,
    y,
    cols: 1,
    rows: 1,
    layer: 0,
    home: { x, y },
    pushable: true,
    follows: true,
    first: true,
    ...more
  });

  it('finds the pieces under one large place among many small ones', () => {
    const inside = (place: PushRect): boolean => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 100 && place.y + place.rows <= 400;
    const pieces: PushPiece[] = [];
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) {
        pieces.push(piece(x, y));
      }
    }
    // the large one pushes all the small ones under it down past it
    const plan = planPush([{ x: 0, y: 0, cols: 100, rows: 60, layer: 0 }], pieces, rules({ ways: ['down'], inside }));
    expect(plan![0]).toEqual({ x: 0, y: 60 });
    expect(plan![99 * 100 + 99]).toEqual({ x: 99, y: 159 });
  });

  it('leaves a piece in the cells the moved item left there, as a line goes on', () => {
    // a is pushed left past the moved item and leads a line; b went into the cells the moved item left, and stays
    const pieces = [piece(2, 2), piece(1, 1, { home: { x: 1, y: 2 }, swapped: { x: 1, y: 1 } })];
    const plan = planPush([{ x: 1, y: 2, cols: 2, rows: 1, layer: 0 }], pieces, rules({ way: 'left', ways: ['left'], line: true }));
    expect(plan).toEqual([
      { x: 0, y: 2 },
      { x: 1, y: 1 }
    ]);
  });

  it('with no way to push, brings back each piece that has room, and leaves the others', () => {
    // c went up into the old cells of b, and its home is under the moved item: d has room to go home
    const pieces = [piece(0, 2, { home: { x: 0, y: 1 } }), piece(0, 1, { home: { x: 0, y: 3 } }), piece(1, 1, { home: { x: 1, y: 0 } })];
    const plan = planPush([{ x: 0, y: 3, cols: 1, rows: 1, layer: 0 }], pieces, rules({ ways: [] }));
    expect(plan).toEqual([
      { x: 0, y: 2 },
      { x: 0, y: 1 },
      { x: 1, y: 0 }
    ]);
  });

  it('moves an earlier piece another way when the first one leaves no room for a piece after it', () => {
    // b slides down onto the cells of c first, where c then has no room; b goes right instead
    const inside = (place: PushRect): boolean => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 2 && place.y + place.rows <= 3;
    const pieces = [piece(0, 1), piece(0, 2, { cols: 2 })];
    const plan = planPush([{ x: 0, y: 0, cols: 1, rows: 2, layer: 0 }], pieces, rules({ inside }));
    expect(plan).toEqual([
      { x: 1, y: 1 },
      { x: 0, y: 2 }
    ]);
  });

  it('takes no other places than the first ones past the tries it is given', () => {
    const inside = (place: PushRect): boolean => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 2 && place.y + place.rows <= 3;
    const pieces = [piece(0, 1), piece(0, 2, { cols: 2 })];
    const gaveUp = vi.fn();
    expect(planPush([{ x: 0, y: 0, cols: 1, rows: 2, layer: 0 }], pieces, rules({ inside, tries: 0, gaveUp }))).toBeNull();
    expect(gaveUp).toHaveBeenCalledTimes(1);
  });

  it('pushes a piece that another knocks aside against the push, when the grid allows it', () => {
    const inside = (place: PushRect): boolean => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 2 && place.y + place.rows <= 2;
    const pieces = [piece(0, 1), piece(1, 1)];
    const mover = { x: 0, y: 0, cols: 1, rows: 2, layer: 0 };
    expect(planPush([mover], pieces, rules({ inside }))).toBeNull();
    expect(planPush([mover], pieces, rules({ inside, against: 'up' }))).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: 0 }
    ]);
  });

  it('gives up, and says so, past its number of tries', () => {
    // a full grid of 3 columns: the piece under the moved one has no room, and the pieces before it try every way
    const inside = (place: PushRect): boolean => place.x >= 0 && place.y >= 0 && place.x + place.cols <= 3 && place.y + place.rows <= 900;
    const pieces: PushPiece[] = [];
    for (let y = 0; y < 900; y++) {
      for (let x = 0; x < 3; x++) {
        pieces.push(piece(x, y));
      }
    }
    const gaveUp = vi.fn();
    expect(planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], pieces, rules({ inside, gaveUp }))).toBeNull();
    expect(gaveUp).toHaveBeenCalledTimes(1);
  });

  it('makes a piece the moved one lands on smaller, off the side of the way, with shrink', () => {
    const pieces = [piece(1, 0, { cols: 3, shrinkable: true, pushable: false })];
    const mover = { x: 0, y: 0, cols: 2, rows: 1, layer: 0 };
    expect(planPush([mover], pieces, rules({ way: 'right', ways: ['right'], shrink: true }))).toEqual([{ x: 2, y: 0, cols: 2, rows: 1 }]);
    // too small for its limits: there is no room, as it is not pushed either
    expect(planPush([mover], pieces, rules({ way: 'right', ways: ['right'], shrink: true, sized: (_, place) => place.cols >= 3 }))).toBeNull();
  });

  it('pushes a column down in its order, and keeps that order (#818)', () => {
    const plan = planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], [piece(0, 0), piece(0, 1), piece(0, 2)], rules());
    expect(plan).toEqual([
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 0, y: 3 }
    ]);
  });

  it('goes another way at the end of the grid, and fails with no way left', () => {
    const column = [piece(0, 0), piece(0, 1), piece(0, 2), piece(0, 3)];
    expect(planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], column, rules())?.[3]).toEqual({ x: 1, y: 3 });
    expect(planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], column, rules({ ways: ['down'] }))).toBeNull();
  });

  it('only goes back with no way to push, and as far as there is room with partial', () => {
    // its home is taken: it stays where it was pushed to, or comes back as far as it can
    const pushed = piece(0, 3, { home: { x: 0, y: 0 } });
    const mover = { x: 0, y: 0, cols: 1, rows: 1, layer: 0 };
    expect(planPush([mover], [pushed], rules({ way: 'up', ways: [] }))).toEqual([{ x: 0, y: 3 }]);
    expect(planPush([mover], [pushed], rules({ way: 'up', ways: [], partial: true }))).toEqual([{ x: 0, y: 1 }]);
  });

  it('asks the app for each place, and goes another way where it says no', () => {
    const valid = vi.fn((i: number, place: { x: number; y: number }) => !(place.x === 0 && place.y === 1));
    expect(planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], [piece(0, 0)], rules({ valid }))).toEqual([{ x: 1, y: 0 }]);
    expect(valid).toHaveBeenCalledWith(0, expect.objectContaining({ x: 0, y: 1 }));
  });

  it('keeps the cells of two pieces on each other when one of them goes along with a line', () => {
    // b and c share a cell at home; c goes along with the line of a, and d may not step onto b
    const pieces = [piece(0, 0), piece(1, 1, { cols: 2 }), piece(2, 1), piece(1, 3)];
    const plan = planPush([{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }], pieces, rules({ ways: ['down'], line: true }));
    const at = plan!.map((place, i) => ({ ...pieces[i], ...place }));
    const onB = at.filter((other, i) => i !== 1 && i !== 2 && other.x < 3 && other.x + other.cols > 1 && other.y === at[1].y);
    expect(onB).toEqual([]);
  });

  it('moves the items further along with a line, beside the pushed one too', () => {
    const plan = planPush(
      [{ x: 0, y: 0, cols: 1, rows: 1, layer: 0 }],
      [piece(0, 0), piece(2, 0), piece(2, 2)],
      rules({ ways: ['down'], line: true })
    );
    expect(plan).toEqual([
      { x: 0, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 3 }
    ]);
  });
});
