import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';
import { GridsterPush } from '../gridsterPush';
import { createPush } from '../gridsterPushing';
import { GridsterPusher } from '../gridsterPushPlan';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options">
    @for (item of items; track item) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class PushGrid {
  options: GridsterConfig = {
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 3,
    maxCols: 3,
    minRows: 3,
    maxRows: 3,
    pushItems: true,
    draggable: { enabled: true }
  };
  items: GridsterItemConfig[];
}

/** the push the tests below run with, see newPush */
let engine: GridsterConfig = {};

function tile(x: number, y: number, cols = 1, rows = 1): GridsterItemConfig {
  return { x, y, cols, rows };
}

function fullGrid(): GridsterItemConfig[] {
  // AAB / CDE / FGH
  return [tile(0, 0, 2), tile(2, 0), tile(0, 1), tile(1, 1), tile(2, 1), tile(0, 2), tile(1, 2), tile(2, 2)];
}

function drag(items: GridsterItemConfig[], index: number, path: [number, number][], options: GridsterConfig = {}): void {
  const fixture = TestBed.createComponent(PushGrid);
  fixture.componentInstance.items = items;
  Object.assign(fixture.componentInstance.options, engine, options);
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  if (options.gridType === GridType.Fit) {
    // jsdom does not calculate layout for the grid's container.
    for (const key of ['offsetWidth', 'clientWidth', 'offsetHeight', 'clientHeight']) {
      Object.defineProperty(grid.el, key, { value: 800 });
    }
  }
  grid.api.calculateLayout();
  const target = grid.grid[index];
  const from = { clientX: target.left + 10, clientY: target.top + 10 };
  target.el.dispatchEvent(new MouseEvent('mousedown', from));
  document.dispatchEvent(new MouseEvent('mousemove', from));
  expect(grid.dragInProgress).toBe(true);
  try {
    for (const [x, y] of path) {
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: x * grid.curColWidth + 10, clientY: y * grid.curRowHeight + 10 }));
      expect(grid.grid.some(item => grid.findItemWithItem(item.$item()))).toBe(false);
    }
  } finally {
    document.dispatchEvent(new MouseEvent('mouseup'));
  }
  for (const item of grid.grid) {
    expect(item.$item()).toMatchObject(item.item());
    expect(grid.findItemWithItem(item.$item())).toBe(false);
  }
}

for (const newPush of [false, true]) {
  describe(newPush ? 'the push of newPush' : 'the push', () => {
    beforeEach(() => (engine = { newPush }));
    afterEach(() => (engine = {}));

    /** a drag of an item in a grid of 4 columns and 8 rows: the places of all items after each step, and after the drop */
    function steps(items: GridsterItemConfig[], index: number, path: [number, number][], options: GridsterConfig): string[] {
      const fixture = TestBed.createComponent(PushGrid);
      fixture.componentInstance.items = items;
      Object.assign(fixture.componentInstance.options, { minCols: 4, maxCols: 4, minRows: 8, maxRows: 8, ...engine, ...options });
      fixture.detectChanges();
      const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
      grid.api.calculateLayout();
      const places = (): string => grid.grid.map(item => `${item.$item().x},${item.$item().y}`).join(' ');
      const target = grid.grid[index];
      const from = { clientX: target.left + 10, clientY: target.top + 10 };
      target.el.dispatchEvent(new MouseEvent('mousedown', from));
      document.dispatchEvent(new MouseEvent('mousemove', from));
      const seen: string[] = [];
      for (const [x, y] of path) {
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: x * grid.curColWidth + 10, clientY: y * grid.curRowHeight + 10 }));
        expect(grid.grid.some(item => grid.findItemWithItem(item.$item()))).toBe(false);
        seen.push(places());
      }
      document.dispatchEvent(new MouseEvent('mouseup'));
      // what is saved has no item on another
      expect(grid.grid.some(item => grid.findItemWithItem(item.$item()))).toBe(false);
      seen.push(items.map(item => `${item.x},${item.y}`).join(' '));
      return seen;
    }

    describe('itemValidateCallback', () => {
      // the item below the dragged one is not allowed a row further down
      const refuse = { itemValidateCallback: (item: GridsterItemConfig) => !(item.x === 0 && item.y === 2) };

      it('pushes an item another way when the app does not allow the place the push would give it', () => {
        const all = [tile(0, 0), tile(0, 1)];
        expect(steps(all, 0, [[0, 1]], refuse)).toEqual(['0,1 1,1', '0,1 1,1']);
      });

      it('does not push it at all when it has no other way: the dragged item stays', () => {
        const all = [tile(0, 0), tile(0, 1)];
        const down = { pushDirections: { north: false, east: false, south: true, west: false }, swap: false };
        expect(steps(all, 0, [[0, 1]], { ...refuse, ...down })).toEqual(['0,0 0,1', '0,0 0,1']);
      });

      it('takes an item that goes along with a line only to places the app allows', () => {
        const all = [tile(0, 0), tile(0, 1), tile(2, 1)];
        const seen = steps(all, 0, [[0, 1]], {
          pushLine: true,
          pushDirections: { north: false, east: false, south: true, west: false },
          itemValidateCallback: item => !(item.x === 2 && item.y === 2)
        });
        expect(seen).toEqual(['0,1 0,2 2,1', '0,1 0,2 2,1']);
      });
    });

    describe('pushBackPartially (#432)', () => {
      // a small item beside a large one of three rows, pushed down only
      const items = (): GridsterItemConfig[] => [tile(0, 0), tile(1, 0, 2, 3)];
      const south = { pushDirections: { north: false, east: false, south: true, west: false } };
      const path: [number, number][] = [
        [1, 0],
        [1, 2],
        [1, 1],
        [0, 1]
      ];

      it('brings a pushed item back as far as there is room as the dragged item moves away', () => {
        expect(steps(items(), 0, path, { ...south, pushBackPartially: true })).toEqual(['1,0 1,1', '1,2 1,3', '1,1 1,2', '0,1 1,0', '0,1 1,0']);
      });

      it('leaves it where it was pushed to until its place is free, without the option', () => {
        expect(steps(items(), 0, path, south)).toEqual(['1,0 1,1', '1,2 1,3', '1,1 1,3', '0,1 1,0', '0,1 1,0']);
      });

      it('saves the place a pushed item came back to', () => {
        const all = items();
        steps(
          all,
          0,
          [
            [1, 0],
            [1, 2],
            [1, 1]
          ],
          { ...south, pushBackPartially: true }
        );
        expect(all.map(item => `${item.x},${item.y}`)).toEqual(['1,1', '1,2']);
      });
    });

    describe('pushLine (#635)', () => {
      // one above another in the first column, and one beside the lower of them
      const items = (): GridsterItemConfig[] => [tile(0, 0), tile(0, 1), tile(2, 1), tile(2, 0)];

      it('moves the items of the rows from a pushed item on with it, and brings them back', () => {
        // down onto the second item: it goes down a row, and so does the one beside it; the one above stays
        expect(steps(items(), 0, [[0, 1]], { pushLine: true, pushDirections: { north: false, east: false, south: true, west: false } })).toEqual([
          '0,1 0,2 2,2 2,0',
          '0,1 0,2 2,2 2,0'
        ]);
        expect(
          steps(
            items(),
            0,
            [
              [0, 1],
              [1, 0]
            ],
            { pushLine: true, pushDirections: { north: false, east: false, south: true, west: false } }
          )
        ).toEqual(['0,1 0,2 2,2 2,0', '1,0 0,1 2,1 2,0', '1,0 0,1 2,1 2,0']);
      });

      it('moves only the item in the way without the option', () => {
        expect(steps(items(), 0, [[0, 1]], { pushDirections: { north: false, east: false, south: true, west: false } })[0]).toBe('0,1 0,2 2,1 2,0');
      });

      const south = { north: false, east: false, south: true, west: false };

      it('brings the items that went along back cell by cell with the pushed one, with pushBackPartially', () => {
        // a small item dragged into a large one, two rows down and one back up; another item is below, in another column
        const all = [tile(0, 0), tile(1, 0, 2, 3), tile(3, 4)];
        expect(
          steps(
            all,
            0,
            [
              [1, 0],
              [1, 2],
              [1, 1]
            ],
            { pushLine: true, pushBackPartially: true, pushDirections: south }
          )
        ).toEqual(['1,0 1,1 3,5', '1,2 1,3 3,7', '1,1 1,2 3,6', '1,1 1,2 3,6']);
      });

      it('lets all items come back when two of them went along with each other in turn', () => {
        const all = [tile(0, 0), tile(0, 1, 3), tile(3, 1)];
        const seen = steps(
          all,
          0,
          [
            [0, 1],
            [1, 1],
            [2, 1],
            [3, 2],
            [3, 0]
          ],
          { pushLine: true, pushDirections: south }
        );
        expect(seen[seen.length - 1]).toBe('3,0 0,1 3,1');
      });

      it('leaves the other items of the group of the dragged item, and the items of another layer', () => {
        const grouped = [{ ...tile(0, 0), group: 'g' }, tile(0, 1), { ...tile(2, 1), group: 'g' }];
        expect(steps(grouped, 0, [[0, 1]], { pushLine: true, pushDirections: south })[0].split(' ')[1]).toBe('0,2');
        const layers = [tile(0, 0), tile(0, 1), { ...tile(2, 1), layerIndex: 2 }];
        expect(steps(layers, 0, [[0, 1]], { pushLine: true, allowMultiLayer: true, pushDirections: south })[0]).toBe('0,1 0,2 2,1');
      });

      it('moves no row with an item that only takes the cells the dragged item left', () => {
        // a full column: the item below cannot go down, and changes places with the dragged one
        const all = [tile(0, 6), tile(0, 7), tile(2, 6)];
        expect(steps(all, 0, [[0, 7]], { pushLine: true, pushDirections: { north: true, east: false, south: true, west: false } })[0]).toBe(
          '0,7 0,6 2,6'
        );
      });

      /** a grid of 4 by 8 cells with an item that comes in from outside it at the first cell, as GridsterGuest has it */
      function guestOver(items: GridsterItemConfig[]): { grid: Gridster; push: GridsterPusher; places: () => string; go: () => boolean } {
        const fixture = TestBed.createComponent(PushGrid);
        fixture.componentInstance.items = items;
        Object.assign(fixture.componentInstance.options, engine, { minCols: 4, maxCols: 4, minRows: 8, maxRows: 8, pushLine: true });
        fixture.detectChanges();
        const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
        const place = tile(0, 0);
        const guest = { $item: () => place, gridster: grid } as unknown as GridsterItem;
        // over the grid, as its guest: its cells are taken
        grid.guest = guest;
        const push = createPush(guest, true);
        /** a step of its drag: the push, and then what follows once it has its place */
        const go = (): boolean => {
          const pushed = push.pushItems(push.fromNorth);
          push.checkPushBack();
          return pushed;
        };
        return { grid, push, go, places: () => grid.grid.map(item => `${item.$item().x},${item.$item().y}`).join(' ') };
      }

      it('moves the line for an item that comes in from outside the grid, which has no object of the app', () => {
        const { push, go, places } = guestOver([tile(0, 0), tile(2, 0)]);
        expect(go()).toBe(true);
        expect(places()).toBe('0,1 2,1');
        push.restoreItems();
        expect(places()).toBe('0,0 2,0');
      });

      it('leaves an item that went along where something else has put it since, as a swap', () => {
        const { grid, push, go, places } = guestOver([tile(0, 0), tile(2, 0)]);
        go();
        grid.grid[1].$item().x = 3;
        push.checkPushBack();
        go();
        expect(places()).toBe('0,1 3,1');
      });

      it('keeps the items apart when the dragged item goes back from a place it cannot have', () => {
        // an item that went along waits beside its place, which the dragged item has; then a move onto an item that stays
        const all = [tile(0, 0), tile(1, 0, 2), tile(1, 1), { ...tile(1, 2), pushEnabled: false }];
        // steps() checks after each move that no two items overlap
        const seen = steps(
          all,
          0,
          [
            [1, 0],
            [1, 1],
            [1, 2]
          ],
          { pushLine: true }
        );
        expect(seen.length).toBe(4);
        expect(new Set(seen[3].split(' ')).size).toBe(4);
      });

      it('takes an item that was pushed since and came back along with its row again', () => {
        const { grid, go, places } = guestOver([tile(0, 0), tile(2, 0)]);
        go();
        expect(places()).toBe('0,1 2,1');
        // as after a push of its own that it came back from
        grid.grid[1].$item().y = 0;
        go();
        expect(places()).toBe('0,1 2,1');
      });

      it('does not take an item that goes along past an item that stays', () => {
        // two rows down under the dragged item; in another column an item with one that stays right below it
        const all = [tile(0, 0, 1, 2), tile(0, 2, 1, 2), tile(2, 2), { ...tile(2, 3), pushEnabled: false }];
        const seen = steps(
          all,
          0,
          [
            [0, 1],
            [0, 2]
          ],
          { pushLine: true, pushDirections: south }
        );
        expect(seen[1]).toBe('0,2 0,4 2,2 2,3');
      });

      it('sends an item that went along and is then pushed itself home, once the item it went along with is', () => {
        const { grid, push, go, places } = guestOver([tile(0, 0), tile(2, 0)]);
        go();
        expect(places()).toBe('0,1 2,1');
        // the item from outside moves onto the one that went along
        const guest = (push as unknown as { gridsterItem: GridsterItem }).gridsterItem.$item();
        guest.x = 2;
        guest.y = 1;
        expect(go()).toBe(true);
        // the first item is home, as the cells it left are free: the other one has nothing to go along with
        expect(grid.grid[1].$item().y).toBe(0);
        guest.x = 3;
        guest.y = 7;
        push.checkPushBack();
        // not in the grid's list, the item from outside holds no cells: all are back at their own
        expect(places()).toBe('0,0 2,0');
      });

      it('pushes an item that went along before to the side the push goes, not to where it once went', () => {
        const all = [tile(0, 0), tile(0, 1, 2), tile(2, 1)];
        const seen = steps(
          all,
          0,
          [
            [0, 1],
            [1, 1],
            [2, 1],
            [2, 2],
            [2, 1]
          ],
          { pushLine: true }
        );
        // the dragged item is back on its cell from below: the item goes up, above it, and its row with it
        expect(seen[4]).toBe('2,1 0,0 2,0');
      });

      it('lets a dragged group have its place: the items that go along do not take the cells of the group', () => {
        const all = [{ ...tile(0, 0), group: 'g' }, { ...tile(2, 0), group: 'g' }, tile(0, 1), tile(2, 2), tile(3, 0)];
        const seen = steps(all, 0, [[0, 1]], { pushLine: true, pushDirections: south });
        expect(seen[0].startsWith('0,1 2,1 0,2')).toBe(true);
      });

      it('leaves an item that a resize has made smaller', () => {
        const { grid, go, places } = guestOver([tile(0, 0), tile(2, 0, 2)]);
        grid.grid[1].$item().cols = 1;
        go();
        expect(places()).toBe('0,1 2,0');
      });

      it('brings every item home when the dragged item is back, also ones that went along both ways', () => {
        const all = [
          tile(1, 0, 1, 2),
          tile(0, 3, 2, 2),
          tile(3, 3),
          { ...tile(4, 0), pushEnabled: false },
          tile(3, 1, 1, 2),
          tile(4, 6),
          tile(2, 0),
          { ...tile(0, 6, 2), pushEnabled: false },
          tile(0, 1, 1, 2)
        ];
        const seen = steps(
          all,
          1,
          [
            [2, 3],
            [2, 2],
            [1, 2],
            [0, 2],
            [0, 3]
          ],
          { pushLine: true, minCols: 5, maxCols: 5, minRows: 7, maxRows: 7 }
        );
        expect(seen[seen.length - 1]).toBe('1,0 0,3 3,3 4,0 3,1 4,6 2,0 0,6 0,1');
      });

      it('takes no item along to a place the app refuses, nor the one behind it', () => {
        const all = [tile(0, 0), tile(0, 1), tile(2, 1), tile(2, 2)];
        const seen = steps(all, 0, [[0, 1]], {
          pushLine: true,
          pushDirections: south,
          itemValidateCallback: item => !(item.x === 2 && item.y === 3)
        });
        // the lower one is not allowed a row down, so the one above it has no room either
        expect(seen).toEqual(['0,1 0,2 2,1 2,2', '0,1 0,2 2,1 2,2']);
      });

      it('saves no item on another when one that went along is refused and its own place is taken', () => {
        const all = [tile(1, 1, 2), tile(1, 2, 1, 2), tile(3, 5, 2), tile(3, 1), tile(1, 0, 2)];
        // steps() checks the saved places
        steps(
          all,
          0,
          [
            [1, 0],
            [2, 0]
          ],
          { pushLine: true, minCols: 5, maxCols: 5, minRows: 6, maxRows: 6, itemValidateCallback: item => !(item.x === 4 && item.y === 2) }
        );
      });

      it('brings all items home after a long way around, when one went along onto the place of a pushed one', () => {
        const all = [tile(3, 1, 1, 2), tile(1, 1, 2, 2), tile(3, 4, 2, 2), tile(0, 4, 1, 2), tile(0, 0, 1, 2)];
        const seen = steps(
          all,
          0,
          [
            [2, 1],
            [2, 2],
            [1, 2],
            [2, 2],
            [2, 3],
            [2, 4],
            [1, 4],
            [3, 1]
          ],
          { pushLine: true, minCols: 5, maxCols: 5, minRows: 6, maxRows: 6 }
        );
        expect(seen[seen.length - 1]).toBe('3,1 1,1 3,4 0,4 0,0');
      });

      it('leaves an item that cannot be pushed, and one with no room', () => {
        const pinned = [tile(0, 0), tile(0, 1), { ...tile(2, 1), pushEnabled: false }, tile(3, 7)];
        expect(steps(pinned, 0, [[0, 1]], { pushLine: true, pushDirections: { north: false, east: false, south: true, west: false } })[0]).toBe(
          '0,1 0,2 2,1 3,7'
        );
      });
    });

    describe('items that cannot be dragged', () => {
      /** grows the first item one row and pushes the items under it, as on a resize */
      function grow(items: GridsterItemConfig[], options: GridsterConfig): boolean {
        const fixture = TestBed.createComponent(PushGrid);
        fixture.componentInstance.items = items;
        Object.assign(fixture.componentInstance.options, engine, options);
        fixture.detectChanges();
        const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
        const first = grid.grid[0];
        const push = createPush(first);
        first.$item().rows += 1;
        const pushed = push.pushItems(push.fromNorth);
        if (pushed) {
          push.checkPushBack();
          push.setPushedItems();
        } else {
          first.$item().rows -= 1;
          push.restoreItems();
        }
        push.destroy();
        return pushed;
      }

      it('are pushed when the grid turns dragging off (#507)', () => {
        const items = [tile(0, 0), tile(0, 1)];
        expect(grow(items, { draggable: { enabled: false } })).toBe(true);
        expect(items[1].y).toBe(2);
      });

      it('take the items of the group of a resized item along with a line, with pushLine (#635)', () => {
        const items = [{ ...tile(0, 0), group: 'g' }, tile(0, 1), { ...tile(2, 1), group: 'g' }];
        expect(grow(items, { pushLine: true })).toBe(true);
        expect(items.map(item => item.y)).toEqual([0, 2, 2]);
      });

      it('stay in place when their own dragging is off', () => {
        const items = [tile(0, 0), { ...tile(0, 1), dragEnabled: false }];
        expect(grow(items, {})).toBe(false);
        expect(items[1].y).toBe(1);
      });
    });

    describe('keeps the order of the items it pushes (#818)', () => {
      const four: GridsterConfig = { minRows: 4, maxRows: 4 };

      it('pushes a column of two down in order when a wide item moves onto it from the right', () => {
        const items = [tile(0, 0), tile(0, 1), tile(1, 0, 2, 2)];
        drag(items, 2, [[0, 0]], four);
        expect(items.map(i => [i.x, i.y])).toEqual([
          [0, 2],
          [0, 3],
          [0, 0]
        ]);
      });

      it('pushes a column of two down in order when a wide item moves onto it from the left', () => {
        const items = [tile(2, 0), tile(2, 1), tile(0, 0, 2, 2)];
        drag(items, 2, [[1, 0]], four);
        expect(items.map(i => [i.x, i.y])).toEqual([
          [2, 2],
          [2, 3],
          [1, 0]
        ]);
      });
    });

    it('rolls back nested pushes when C cannot fit on the right half of A', () => {
      const items = fullGrid();
      drag(items, 2, [[1, 0]]);
      expect(items).toEqual(fullGrid());
    });

    it('keeps wide items apart when a tall tile crosses a two-column fit grid', () => {
      // AB / CB / D. / EE / FF / FF / GG / GG
      const items = [tile(0, 0), tile(1, 0, 1, 2), tile(0, 1), tile(0, 2), tile(0, 3, 2), tile(0, 4, 2, 2), tile(0, 6, 2, 2)];
      drag(
        items,
        1,
        [
          [0, 0],
          [0, 1],
          [0, 2],
          [0, 3],
          [1, 3]
        ],
        {
          gridType: GridType.Fit,
          minCols: 2,
          maxCols: 2,
          minRows: 8,
          maxRows: 8
        }
      );
    });

    it('keeps a pending swap when a push occupies the starting cell', () => {
      const items = fullGrid();
      drag(items, 4, [
        [2, 0],
        [0, 1]
      ]);
    });

    it('does not commit a swap with a tile that can still be pushed back', () => {
      // AAB. / CDEF / GGH.
      const items = [tile(0, 0, 2), tile(2, 0), tile(0, 1), tile(1, 1), tile(2, 1), tile(3, 1), tile(0, 2, 2), tile(2, 2)];
      drag(
        items,
        0,
        [
          [1, 0],
          [1, 1],
          [1, 2],
          [1, 0]
        ],
        { minCols: 4, maxCols: 4, swapWhileDragging: true }
      );
    });

    it('still pushes a chain into an available cell', () => {
      const items = [tile(0, 0), tile(1, 0)];
      drag(items, 0, [[1, 0]]);
      expect(items).toEqual([tile(1, 0), tile(2, 0)]);
    });

    it('still swaps tiles when neither can be pushed', () => {
      const items = fullGrid();
      drag(items, 4, [[2, 0]]);
      expect(items[1]).toEqual(tile(2, 1));
      expect(items[4]).toEqual(tile(2, 0));
    });

    describe('pushing only north and south (#941)', () => {
      const vertical: GridsterConfig = {
        minCols: 3,
        maxCols: 3,
        minRows: 6,
        maxRows: 6,
        swap: false,
        pushDirections: { north: true, south: true, east: false, west: false }
      };

      // the rows of the 5 items after the 4th is dragged up to row 2, 1 or 0
      const expected: Record<number, number[]> = { 2: [0, 1, 3, 2, 4], 1: [0, 2, 3, 1, 4], 0: [1, 2, 3, 0, 4] };
      for (const target of [2, 1, 0]) {
        it('moves the 4th of 5 stacked items up to row ' + target + ', shifting only the items it passes', () => {
          const items = [tile(0, 0), tile(0, 1), tile(0, 2), tile(0, 3), tile(0, 4)];
          const path: [number, number][] = [];
          for (let y = 2; y >= target; y--) {
            path.push([0, y]);
          }
          drag(items, 3, path, vertical);
          expect(items.map(i => i.y)).toEqual(expected[target]);
        });
      }

      it('moves an item down a stack that fills the grid the same way', () => {
        const items = [tile(0, 0), tile(0, 1), tile(0, 2), tile(0, 3), tile(0, 4)];
        drag(
          items,
          1,
          [
            [0, 2],
            [0, 3]
          ],
          { ...vertical, minRows: 5, maxRows: 5 }
        );
        expect(items.map(i => i.y)).toEqual([0, 3, 1, 2, 4]);
      });

      it('does not push an item back past an item that is resized onto it', () => {
        const fixture = TestBed.createComponent(PushGrid);
        fixture.componentInstance.items = [tile(0, 0), tile(0, 1), tile(0, 2)];
        Object.assign(fixture.componentInstance.options, engine, vertical, { minRows: 3, maxRows: 3 });
        fixture.detectChanges();
        const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
        const [, middle, last] = grid.grid;
        // the middle item grows onto the last one, which cannot go further south
        middle.$item().rows = 2;

        expect(createPush(middle).pushItems('fromNorth')).toBe(false);
        expect(last.$item().y).toBe(2);
      });

      it('moves the item it lands on only into the cells the dragged item left', () => {
        // a fast move from row 0 onto the 3-row item at rows 2-4
        const items = [tile(0, 0), tile(0, 2, 1, 3)];
        drag(items, 0, [[0, 4]], { ...vertical, minRows: 5, maxRows: 5 });
        if (!newPush) {
          // above it is rows 1-3, which the drag never left: the dragged item goes as far as it is free, to row 1 (#404)
          expect(items.map(i => i.y)).toEqual([1, 2]);
        } else {
          // the cells the drag passed since it started are free for it: it moves up, as in a list
          expect(items.map(i => i.y)).toEqual([4, 1]);
        }
      });

      it('does not push a third item to make room for the item it lands on', () => {
        // C, a 2-row B, the dragged A and D: B fits neither above nor in the 1 row A leaves
        const items = [tile(0, 0), tile(0, 1, 1, 2), tile(0, 3), tile(0, 4)];
        drag(items, 2, [[0, 2]], vertical);
        expect(items.map(i => i.y)).toEqual([0, 1, 3, 4]);
      });

      it('does not reorder a deeper stack it does not pass', () => {
        const items = [tile(0, 0), tile(0, 1), tile(0, 2), tile(0, 3), tile(0, 4), tile(0, 5)];
        drag(items, 4, [[0, 3]], { ...vertical, minRows: 7, maxRows: 7 });
        expect(items.map(i => i.y)).toEqual([0, 1, 2, 4, 3, 5]);
      });
    });
  });
}

describe('a push that gives up', () => {
  it('warns once for a drag, not for each way it tries', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // a full grid: there is no room to push anything to
    const items = Array.from({ length: 100 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), cols: 1, rows: 1 }));
    const fixture = TestBed.createComponent(PushGrid);
    fixture.componentInstance.items = items;
    Object.assign(fixture.componentInstance.options, { minCols: 10, maxCols: 10, minRows: 10, maxRows: 10 });
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    grid.api.calculateLayout();
    const item = grid.grid[44];
    const push = new GridsterPush(item);
    for (let move = 0; move < 3; move++) {
      item.$item().cols = 2;
      push.pushItems(push.fromWest);
      push.checkPushBack();
    }
    expect(warn.mock.calls.filter(call => call[0] === 'max iteration reached').length).toBe(1);
    warn.mockRestore();
  });
});

describe('an itemValidateCallback that is a method of the options', () => {
  it('reads the other options in a push, also for the items of a line', () => {
    const items = [tile(0, 0), tile(1, 0), tile(3, 0)];
    const options = {
      minCols: 6,
      maxCols: 6,
      pushLine: true,
      last: 4,
      itemValidateCallback(this: { last: number }, item: GridsterItemConfig): boolean {
        return item.x <= this.last;
      }
    };
    drag(items, 0, [[1, 0]], options);
    expect(items.every(item => item.x <= 4)).toBe(true);
    expect(items[0]).toMatchObject({ x: 1, y: 0 });
  });
});
