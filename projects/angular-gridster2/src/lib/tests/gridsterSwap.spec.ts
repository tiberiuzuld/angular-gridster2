import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options">
    @for (item of items; track item) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class SwapGrid {
  options: GridsterConfig = {
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 3,
    maxCols: 3,
    minRows: 4,
    maxRows: 4,
    pushItems: false,
    swap: true,
    draggable: { enabled: true }
  };
  items: GridsterItemConfig[];
}

/** the push the tests below run with, see newPush */
let engine: GridsterConfig = {};

function tile(x: number, y: number, cols = 1, rows = 1): GridsterItemConfig {
  return { x, y, cols, rows };
}

/** drags an item through the cells of the path, by the top left corner of the item, and drops it */
function drag(items: GridsterItemConfig[], index: number, path: [number, number][], options: GridsterConfig = {}): void {
  const fixture = TestBed.createComponent(SwapGrid);
  fixture.componentInstance.items = items;
  Object.assign(fixture.componentInstance.options, engine, options);
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  const target = grid.grid[index];
  const from = { clientX: target.left + 10, clientY: target.top + 10 };
  target.el.dispatchEvent(new MouseEvent('mousedown', from));
  document.dispatchEvent(new MouseEvent('mousemove', from));
  try {
    for (const [x, y] of path) {
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: x * grid.curColWidth + 10, clientY: y * grid.curRowHeight + 10 }));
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
  describe(newPush ? 'the swap of newPush' : 'GridsterSwap', () => {
    beforeEach(() => {
      engine = { newPush };
      TestBed.configureTestingModule({ imports: [SwapGrid] });
    });

    it('swaps items of the same size', () => {
      const items = [tile(0, 0), tile(1, 0)];
      drag(items, 0, [[1, 0]]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [1, 0],
        [0, 0]
      ]);
    });

    it('swaps a wide item with the two items it is dragged onto, which keep their order (#689)', () => {
      const items = [tile(0, 0, 2, 1), tile(0, 1), tile(1, 1)];
      drag(items, 0, [[0, 1]], { swapMultiple: true });
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 1],
        [0, 0],
        [1, 0]
      ]);
    });

    it('swaps an item with several items of other sizes, two rows away (#689)', () => {
      const items = [tile(0, 0, 3, 2), tile(0, 2, 2, 2), tile(2, 2, 1, 1), tile(2, 3, 1, 1)];
      drag(
        items,
        0,
        [
          [0, 1],
          [0, 2]
        ],
        { swapMultiple: true }
      );
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 2],
        [0, 0],
        [2, 0],
        [2, 1]
      ]);
    });

    it('gives the items it swapped with their places back when the item is dragged back (#689)', () => {
      const items = [tile(0, 0, 2, 1), tile(0, 1), tile(1, 1)];
      drag(
        items,
        0,
        [
          [0, 1],
          [0, 0]
        ],
        { swapMultiple: true }
      );
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [0, 1],
        [1, 1]
      ]);
    });

    it('does not swap with several items when one of them has no room where the item was (#689)', () => {
      // the item below is three columns wide: it does not fit in the two columns the dragged item leaves
      const items = [tile(0, 0, 2, 1), tile(0, 1, 3, 1), tile(2, 0)];
      drag(items, 0, [[0, 1]], { swapMultiple: true });
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [0, 1],
        [2, 0]
      ]);
    });

    it('does not swap with several items when one of them cannot be dragged (#689)', () => {
      const items = [tile(0, 0, 2, 1), tile(0, 1), { ...tile(1, 1), dragEnabled: false }];
      drag(items, 0, [[0, 1]], { swapMultiple: true });
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [0, 1],
        [1, 1]
      ]);
    });

    it('does not swap with several items without swapMultiple', () => {
      const items = [tile(0, 0, 2, 1), tile(0, 1), tile(1, 1)];
      drag(items, 0, [[0, 1]]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [0, 1],
        [1, 1]
      ]);
    });

    it('swaps a tall item dragged one row down over a short one, as soon as it fits (#882)', () => {
      const items = [tile(0, 0, 1, 2), tile(0, 2)];
      drag(items, 0, [[0, 1]]);
      expect(items.map(i => i.y)).toEqual([1, 0]);
    });

    it('swaps a wide item dragged one column right over a narrow one (#882)', () => {
      const items = [tile(0, 0, 2, 1), tile(2, 0)];
      drag(items, 0, [[1, 0]]);
      expect(items.map(i => i.x)).toEqual([1, 0]);
    });

    it('drops an item on the free cell it is dragged to after passing over another', () => {
      const items = [tile(0, 0), tile(1, 0)];
      drag(items, 0, [
        [1, 0],
        [2, 0]
      ]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [2, 0],
        [1, 0]
      ]);
    });

    it('puts both items back when the tall item is dragged back to its place', () => {
      const items = [tile(0, 0, 1, 2), tile(0, 2)];
      drag(items, 0, [
        [0, 1],
        [0, 0]
      ]);
      expect(items.map(i => i.y)).toEqual([0, 2]);
    });

    it('puts the short item back when the tall item moves on, off it', () => {
      const items = [tile(0, 0, 1, 2), tile(0, 2)];
      drag(items, 0, [
        [0, 1],
        [1, 1]
      ]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [1, 1],
        [0, 2]
      ]);
    });

    it('does not swap items of the same size that only partly overlap', () => {
      const items = [tile(0, 0, 2, 2), tile(2, 0, 2, 2)];
      drag(items, 0, [[1, 0]], { minCols: 4, maxCols: 4 });
      expect(items.map(i => i.x)).toEqual([0, 2]);
    });

    it('does not swap a tall item that only reaches the edge of a short one', () => {
      // the dragged item covers row 1 of the 3-row item, not its first cell
      const items = [tile(0, 0, 1, 2), tile(0, 2), tile(1, 0, 1, 3)];
      drag(items, 1, [[1, 1]]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [0, 2],
        [1, 0]
      ]);
    });

    it('does not swap when the item it lands on does not fit in the place left', () => {
      // the 2-row item cannot go into the 1-row place of the dragged item, above another item
      const items = [tile(0, 0), tile(1, 0, 1, 2), tile(0, 1)];
      drag(items, 0, [[1, 0]]);
      expect(items.map(i => [i.x, i.y])).toEqual([
        [0, 0],
        [1, 0],
        [0, 1]
      ]);
    });
  });
}
