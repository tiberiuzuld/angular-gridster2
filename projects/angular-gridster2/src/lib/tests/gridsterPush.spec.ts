import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';
import { GridsterPush } from '../gridsterPush';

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
  Object.assign(fixture.componentInstance.options, options);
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

describe('GridsterPush', () => {
  describe('items that cannot be dragged', () => {
    /** grows the first item one row and pushes the items under it, as on a resize */
    function grow(items: GridsterItemConfig[], options: GridsterConfig): boolean {
      const fixture = TestBed.createComponent(PushGrid);
      fixture.componentInstance.items = items;
      Object.assign(fixture.componentInstance.options, options);
      fixture.detectChanges();
      const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
      const first = grid.grid[0];
      const push = new GridsterPush(first);
      first.$item().rows += 1;
      const pushed = push.pushItems(push.fromNorth);
      if (pushed) {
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
      Object.assign(fixture.componentInstance.options, vertical, { minRows: 3, maxRows: 3 });
      fixture.detectChanges();
      const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
      const [, middle, last] = grid.grid;
      // the middle item grows onto the last one, which cannot go further south
      middle.$item().rows = 2;

      expect(new GridsterPush(middle).pushItems('fromNorth')).toBe(false);
      expect(last.$item().y).toBe(2);
    });

    it('moves the item it lands on only into the cells the dragged item left', () => {
      // a fast move from row 0 onto the 3-row item at rows 2-4: above it is rows 1-3, which the drag never left
      const items = [tile(0, 0), tile(0, 2, 1, 3)];
      // the dragged item goes as far as it is free, to row 1 (#404)
      drag(items, 0, [[0, 4]], { ...vertical, minRows: 5, maxRows: 5 });
      expect(items.map(i => i.y)).toEqual([1, 2]);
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
