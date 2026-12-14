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
});
