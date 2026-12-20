import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { CompactType, GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()">
    @for (item of items(); track $index) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class PlacementGrid {
  options = signal<GridsterConfig>({
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 6,
    maxCols: 6,
    minRows: 3,
    maxRows: 3
  });
  items = signal<GridsterItemConfig[]>([]);
}

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): Gridster {
  const fixture = TestBed.createComponent(PlacementGrid);
  fixture.componentInstance.items.set(items);
  fixture.componentInstance.options.update(own => ({ ...own, ...options }));
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
  return grid;
}

describe('the next free place for an item', () => {
  it('is looked for from the first column in the rows after the one the search starts in', () => {
    const grid = setup([{ x: 4, y: 0, cols: 2, rows: 2 }]);
    expect(grid.api.getLastPossiblePosition({ x: 0, y: 0, cols: 1, rows: 1 })).toMatchObject({ x: 0, y: 2 });

    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.api.getNextPossiblePosition(item, { x: 5, y: 0 })).toBe(true);
    expect(item).toMatchObject({ x: 0, y: 1 });
  });

  it('starts at the column given in the row the search starts in', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.api.getNextPossiblePosition(item, { x: 3, y: 1 })).toBe(true);
    expect(item).toMatchObject({ x: 3, y: 1 });
  });
});

describe('the place a compact type shows for a dragged item', () => {
  const dragged = (compactType: CompactType): GridsterItemConfig => {
    const grid = setup([], { compactType });
    const item = { x: 2, y: 1, cols: 1, rows: 1 };
    grid.compact.checkCompactItem(item);
    return item;
  };

  it('is at the right edge with compactRight', () => {
    expect(dragged(CompactType.CompactRight)).toMatchObject({ x: 5, y: 1 });
  });

  it('is at the right edge and then at the top with compactRight&Up', () => {
    expect(dragged(CompactType.CompactRightAndUp)).toMatchObject({ x: 5, y: 0 });
  });
});

describe('compactGrid with items that are not compacted', () => {
  it('flows the other items around an item with compactEnabled false, which stays', () => {
    const items: GridsterItemConfig[] = [
      { x: 0, y: 0, cols: 2, rows: 1, compactEnabled: false },
      { x: 3, y: 2, cols: 1, rows: 1 },
      { x: 0, y: 2, cols: 4, rows: 1 }
    ];
    const grid = setup(items, { compactType: CompactType.CompactGrid });
    // the wide one is first in its row: it goes after the item that stays, and the other to the next row
    expect(items.map(item => [item.x, item.y])).toEqual([
      [0, 0],
      [0, 1],
      [2, 0]
    ]);
    for (const item of grid.grid) {
      expect(grid.findItemWithItem(item.$item())).toBe(false);
    }
  });

  it('keeps an item off the items that stay and inside the grid when the flow has no room for it', () => {
    const items: GridsterItemConfig[] = [
      // stays, over the four last columns of all three rows
      { x: 2, y: 0, cols: 4, rows: 3, compactEnabled: false },
      { x: 0, y: 0, cols: 1, rows: 2 },
      { x: 1, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 1, cols: 1, rows: 1 },
      // the flow reaches it in a fourth row, which the grid does not have
      { x: 0, y: 2, cols: 2, rows: 1 }
    ];
    const grid = setup(items, { compactType: CompactType.CompactGrid });
    const last = items[4];
    expect(last.y + last.rows).toBeLessThanOrEqual(3);
    expect(grid.checkCollisionTwoItems(items[0], last)).toBe(false);
    expect(items[0]).toMatchObject({ x: 2, y: 0 });
  });

  it('leaves an item that has no room in the flow on the cells it has, when they are free', () => {
    const items: GridsterItemConfig[] = [
      { x: 2, y: 0, cols: 1, rows: 1, compactEnabled: false },
      { x: 0, y: 0, cols: 1, rows: 2 },
      { x: 1, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 1, cols: 1, rows: 1 },
      { x: 2, y: 1, cols: 1, rows: 1 }
    ];
    // a full grid of three columns and two rows, which could have more columns
    const grid = setup(items, { compactType: CompactType.CompactGrid, minCols: 3, maxCols: 6, minRows: 2, maxRows: 2 });
    expect(grid.columns).toBe(3);
    for (const item of items) {
      expect(item.x + item.cols).toBeLessThanOrEqual(3);
    }
    for (const item of grid.grid) {
      expect(grid.findItemWithItem(item.$item())).toBe(false);
    }
  });

  it('lays the items out from the first cell when all are compacted', () => {
    const items: GridsterItemConfig[] = [
      { x: 2, y: 1, cols: 2, rows: 1 },
      { x: 4, y: 2, cols: 1, rows: 1 }
    ];
    setup(items, { compactType: CompactType.CompactGrid });
    expect(items.map(item => [item.x, item.y])).toEqual([
      [0, 0],
      [2, 0]
    ]);
  });
});
