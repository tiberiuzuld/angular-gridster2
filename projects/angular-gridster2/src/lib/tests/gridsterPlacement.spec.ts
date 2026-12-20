import { Component, createComponent, EnvironmentInjector, Injector, signal } from '@angular/core';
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

  it('is not taken by an item that found no room', () => {
    const row = { minCols: 10, maxCols: 10, minRows: 1, maxRows: 1, disableWarnings: true };
    const small = { x: -1, y: -1, cols: 1, rows: 1 };
    const grid = setup([{ x: 0, y: 0, cols: 5, rows: 1 }, { x: 7, y: 0, cols: 3, rows: 1 }, { x: -1, y: -1, cols: 3, rows: 1 }, small], row);
    expect(grid.grid[2].notPlaced).toBe(true);
    expect(grid.grid[3].notPlaced).toBe(false);
    expect(small).toMatchObject({ x: 5, y: 0 });
  });

  it('is looked for with an itemValidateCallback that is a method of the options', () => {
    const options = {
      first: 2,
      itemValidateCallback(this: { first: number }, item: GridsterItemConfig): boolean {
        return item.x >= this.first;
      }
    };
    const grid = setup([], options);
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.getNextPossiblePosition(item)).toBe(true);
    expect(item).toMatchObject({ x: 2, y: 0 });
  });

  it('is found next to a hidden item without an end', () => {
    const endless = Object.freeze({ x: 0, y: 0, cols: Infinity, rows: 1 });
    const grid = setup([endless], { disableAutoPositionOnConflict: true, disableWarnings: true });
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.getNextPossiblePosition(item)).toBe(true);
    expect(item).toMatchObject({ x: 0, y: 1 });
  });

  it('is not found for an item without an end, next to a hidden one without an end', () => {
    const endless = (): GridsterItemConfig => Object.freeze({ x: 0, y: 0, cols: 1, rows: Infinity });
    const grid = setup([endless()], { disableAutoPositionOnConflict: true, disableWarnings: true });
    expect(grid.grid[0].notPlaced).toBe(true);
    expect(grid.getNextPossiblePosition({ ...endless() })).toBe(false);
  });

  it('is found next to an item without an end, in a grid without a limit', () => {
    const limits = { maxRows: Infinity, maxItemRows: Infinity, maxItemArea: Infinity };
    // not laid out: its lines would be without an end too
    const grid = setup([], limits);
    grid.rows = Infinity;
    const endless = { x: 0, y: 0, cols: 1, rows: Infinity };
    grid.guest = { $item: () => endless } as unknown as GridsterItem;
    grid.setGridDimensions = () => undefined;
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.getNextPossiblePosition(item)).toBe(true);
    expect(item).toMatchObject({ x: 1, y: 0 });
    grid.guest = null;
  });

  it('is the first one that has no collision, cell by cell', () => {
    let state = 3;
    const next = (below: number): number => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return Math.floor((state / 4294967296) * below);
    };
    let found = 0;
    for (let layout = 0; layout < 60; layout++) {
      const items = Array.from({ length: 3 + next(8) }, () => ({
        x: next(6),
        y: next(7),
        cols: next(4),
        rows: next(4),
        layerIndex: next(2)
      }));
      const grid = setup(items, {
        minRows: 5,
        maxRows: 5,
        disableWarnings: true,
        // also items of no size, as collapsed ones
        minItemCols: 0,
        minItemRows: 0,
        minItemArea: 0,
        // overlapping items stay where they are, so the search meets those too
        disableAutoPositionOnConflict: true,
        allowMultiLayer: layout % 3 === 0,
        itemValidateCallback: layout % 2 ? item => (item.x + item.y) % 3 !== 1 : undefined
      });
      for (let tries = 0; tries < 8; tries++) {
        const size = { cols: next(4), rows: next(4), layerIndex: next(2) };
        const from = tries % 2 ? { x: next(6), y: next(5) } : { x: 0, y: 0 };
        let first: { x: number; y: number } | null = null;
        let last = { x: 0, y: 0 };
        for (let y = from.y; y < grid.rows && !first; y++) {
          for (let x = y === from.y ? from.x : 0; x < grid.columns && !first; x++) {
            last = { x, y };
            first = grid.checkCollision({ ...size, x, y }) ? null : last;
          }
        }
        if (!first && !(size.cols && size.rows)) {
          // one of no size still fits after the last row or column of a full grid
          continue;
        }
        const item = { ...size, x: 0, y: 0 };
        expect(grid.getNextPossiblePosition(item, from)).toBe(!!first);
        // also where a search that finds nothing ends: the item is hidden there
        expect(item).toMatchObject(last);
        found += first ? 1 : 0;
      }
      TestBed.resetTestingModule();
    }
    expect(found).toBeGreaterThan(50);
  });
});

describe('an item the app changes in its itemValidateCallback', () => {
  it('is not under the next free place', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    let moved = false;
    fixture.componentInstance.options.update(own => ({
      ...own,
      itemValidateCallback: item => {
        if (!moved && item.x === 1) {
          moved = true;
          fixture.componentInstance.items.set([{ x: 2, y: 0, cols: 1, rows: 1 }]);
          fixture.changeDetectorRef.detectChanges();
        }
        return item.x !== 1;
      }
    }));
    fixture.detectChanges();
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.getNextPossiblePosition(item)).toBe(true);
    expect(moved).toBe(true);
    expect(item).toMatchObject({ x: 3, y: 0 });
  });

  it('leaves the cells free that it was on, when the app removes it', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 2, y: 0, cols: 2, rows: 1 }]);
    let removed = false;
    fixture.componentInstance.options.update(own => ({
      ...own,
      minRows: 1,
      maxRows: 1,
      minCols: 4,
      maxCols: 4,
      itemValidateCallback: item => {
        if (item.x === 0) {
          removed = true;
          fixture.componentInstance.items.set([]);
          fixture.changeDetectorRef.detectChanges();
        }
        return item.x > 1;
      }
    }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    expect(grid.getNextPossiblePosition(item)).toBe(true);
    expect(removed).toBe(true);
    expect(item).toMatchObject({ x: 2, y: 0 });
  });
});

describe('collision checks that share the places of the items', () => {
  it('know the new object set on an item with setInput, before change detection', () => {
    const grid = setup([]);
    const ref = createComponent(GridsterItem, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      elementInjector: Injector.create({ providers: [{ provide: Gridster, useValue: grid }] })
    });
    ref.setInput('item', { x: 0, y: 0, cols: 1, rows: 1 });
    ref.changeDetectorRef.detectChanges();
    grid.sharePlaces(() => {
      expect(grid.findItemWithItem({ x: 3, y: 1, cols: 1, rows: 1 })).toBe(false);
      ref.setInput('item', { x: 3, y: 1, cols: 1, rows: 1 });
      expect(grid.findItemWithItem({ x: 0, y: 0, cols: 1, rows: 1 })).toBe(false);
      expect(grid.findItemWithItem({ x: 3, y: 1, cols: 1, rows: 1 })).toBe(ref.instance);
    });
    ref.destroy();
  });

  it('know the new object the app gives an item in the meantime', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    grid.sharePlaces(() => {
      // as an itemValidateCallback that runs change detection does
      fixture.componentInstance.items.set([{ x: 3, y: 1, cols: 1, rows: 1 }]);
      fixture.changeDetectorRef.detectChanges();
      const item = grid.grid[0];
      expect(item.$item()).toMatchObject({ x: 3, y: 1 });
      expect(grid.findItemWithItem(item.$item())).toBe(false);
      expect(grid.findItemWithItem({ x: 0, y: 0, cols: 1, rows: 1 })).toBe(false);
      expect(grid.findItemWithItem({ x: 3, y: 1, cols: 1, rows: 1 })).toBe(item);
    });
  });

  it('find an item where it was moved to in the meantime', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    grid.sharePlaces(() => {
      const place = { x: 3, y: 1, cols: 1, rows: 1 };
      expect(grid.findItemWithItem(place)).toBe(false);
      grid.grid[0].$item().x = 3;
      grid.grid[0].$item().y = 1;
      expect(grid.findItemWithItem(place)).toBe(grid.grid[0]);
      expect(grid.findItemsWithItem(place)).toEqual([grid.grid[0]]);
    });
  });

  it('do not find an item that is removed in the meantime, and find the ones after it', () => {
    const grid = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 2, y: 0, cols: 1, rows: 1 }
    ]);
    const [first, second] = grid.grid;
    grid.sharePlaces(() => {
      grid.removeItem(first);
      expect(grid.findItemWithItem({ x: 0, y: 0, cols: 1, rows: 1 })).toBe(false);
      expect(grid.findItemWithItem({ x: 2, y: 0, cols: 1, rows: 1 })).toBe(second);
    });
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

describe('the smallest size of a cell in a grid that fits (#851)', () => {
  /** a grid in a box of 600 by 300 pixels */
  function sized(options: GridsterConfig): Gridster {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, ...options }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300, configurable: true });
    Object.defineProperty(grid.el, 'clientWidth', { value: 600 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300, configurable: true });
    grid.api.calculateLayout();
    return grid;
  }

  it('divides the grid between the cells without the options', () => {
    const grid = sized({ minRows: 6, maxRows: 6 });
    expect([grid.curColWidth, grid.curRowHeight]).toEqual([100, 50]);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
  });

  it('keeps the rows at minRowHeight and scrolls along them, and leaves the columns', () => {
    const grid = sized({ minRows: 6, maxRows: 6, minRowHeight: 80 });
    expect([grid.curColWidth, grid.curRowHeight]).toEqual([100, 80]);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(true);
    expect(grid.el.classList.contains('gridster-scroll-x')).toBe(false);
    expect(grid.gridRenderer.getSpacerStyle()).toMatchObject({ display: 'block', height: '480px' });
  });

  it('keeps the columns at minColWidth and scrolls along them', () => {
    const grid = sized({ minColWidth: 150 });
    expect(grid.curColWidth).toBe(150);
    expect(grid.el.classList.contains('gridster-scroll-x')).toBe(true);
  });

  it('counts the gap between the items in', () => {
    const grid = sized({ minRows: 6, maxRows: 6, minRowHeight: 80, margin: 10, outerMargin: false });
    expect(grid.curRowHeight).toBe(90);
  });

  it('leaves cells that are larger, and stops to scroll when they are again', () => {
    const grid = sized({ minRows: 6, maxRows: 6, minRowHeight: 80 });
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(true);
    Object.defineProperty(grid.el, 'offsetHeight', { value: 600, configurable: true });
    Object.defineProperty(grid.el, 'clientHeight', { value: 600, configurable: true });
    grid.api.calculateLayout();
    expect(grid.curRowHeight).toBe(100);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
  });

  it('does not start or stop to scroll during a drag, and keeps the rows the drag added', () => {
    const grid = sized({ minRows: 3, maxRows: 12, minRowHeight: 80 });
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
    grid.dragInProgress = true;
    grid.grid[0].$item().y = 7;
    grid.api.calculateLayout();
    // eight rows would be lower than the smallest height: not before the end of the drag
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
    grid.dragInProgress = false;
    grid.api.calculateLayout();
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(true);
    expect(grid.curRowHeight).toBe(80);

    // and as a grid that scrolls it keeps its rows during a drag
    grid.dragInProgress = true;
    grid.grid[0].$item().y = 0;
    grid.api.calculateLayout();
    expect(grid.rows).toBe(8);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(true);
    grid.dragInProgress = false;
  });

  it('does not scroll for rows that a rowHeightRatio makes lower, when they all fit at the smallest height', () => {
    // six rows of 50 pixels, halved by the ratio; at 40 pixels they take 240 of the 300 there are
    const grid = sized({ minRows: 6, maxRows: 6, rowHeightRatio: 0.5, minRowHeight: 40 });
    expect(grid.curRowHeight).toBe(40);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
    expect(grid.curColWidth).toBe(100);
  });

  it('keeps rows that a rowHeightRatio makes lower at the smallest height in a layout during a drag', () => {
    const grid = sized({ minRows: 6, maxRows: 6, rowHeightRatio: 0.5, minRowHeight: 40 });
    expect(grid.curRowHeight).toBe(40);
    grid.dragInProgress = true;
    grid.api.calculateLayout();
    expect(grid.curRowHeight).toBe(40);
    grid.dragInProgress = false;
  });

  it('does not scroll for rows that a rowHeightRatio makes higher than the smallest height', () => {
    // six rows of 50 pixels, doubled by the ratio: higher than 80, and past the end of the grid as without the option
    const grid = sized({ minRows: 6, maxRows: 6, rowHeightRatio: 2, minRowHeight: 80 });
    expect(grid.curRowHeight).toBe(100);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
  });

  it('does not scroll, or keep a scrollbar of no size in mind, while the grid has no size', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, minRows: 6, maxRows: 6, minRowHeight: 80 }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    grid.api.calculateLayout();
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
    // and its cells have no size made up from the option: the items wait for the grid to have one
    expect(grid.curRowHeight).toBeLessThanOrEqual(0);
    // shown: 600 by 300 pixels, with a scrollbar of 15
    let scrolls = false;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => (scrolls || grid.el.style.overflowY === 'scroll' ? 585 : 600) });
    grid.api.calculateLayout();
    scrolls = true;
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(true);
    expect(grid.curColWidth).toBe(97.5);
  });

  it('scrolls along both axes when the scrollbar of one takes the room the other had', () => {
    // six columns of 100 pixels fit the 600 there are, and not the 585 beside a scrollbar
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, minRows: 6, maxRows: 6, minRowHeight: 80, minColWidth: 100 }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => (grid.el.style.overflowY === 'scroll' ? 585 : 600) });
    grid.api.calculateLayout();
    expect(grid.minSized).toEqual({ x: true, y: true });
    expect([grid.curColWidth, grid.curRowHeight]).toEqual([100, 80]);
    // the same answer from the same size, whatever it was before
    grid.api.calculateLayout();
    expect(grid.minSized).toEqual({ x: true, y: true });
  });

  it('is not in the mobile layout for the room its scrollbar takes', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({
      ...own,
      gridType: GridType.Fit,
      minRows: 6,
      maxRows: 6,
      minRowHeight: 80,
      mobileBreakpoint: 590
    }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => (grid.el.style.overflowY === 'scroll' ? 585 : 600) });
    grid.api.calculateLayout();
    expect(grid.minSized.y).toBe(true);
    grid.api.calculateLayout();
    expect(grid.mobile).toBe(false);
    expect(grid.minSized.y).toBe(true);
  });

  it('takes the height of the horizontal scrollbar off the rows, which is not the width of the vertical one', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, minColWidth: 150 }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    // a vertical scrollbar of 6 pixels and a horizontal one of 15
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => (grid.el.style.overflowY === 'scroll' ? 594 : 600) });
    Object.defineProperty(grid.el, 'clientHeight', { get: () => (grid.el.style.overflowX === 'scroll' ? 285 : 300) });
    grid.api.calculateLayout();
    expect(grid.minSized).toEqual({ x: true, y: false });
    // three rows in the 285 pixels above the scrollbar
    expect(grid.curRowHeight).toBe(95);
  });

  it('follows a scrollbar that takes another width than it did', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, minRows: 6, maxRows: 6, minRowHeight: 80 }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    // scrollbars that lie over the content at first, and take 15 pixels later
    let scrollbar = 0;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    Object.defineProperty(grid.el, 'scrollHeight', { value: 480 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => 600 - scrollbar });
    grid.api.calculateLayout();
    expect(grid.minSized.y).toBe(true);
    expect(grid.curColWidth).toBe(100);
    scrollbar = 15;
    grid.api.calculateLayout();
    expect(grid.curColWidth).toBe(97.5);
  });

  it('stops to scroll during a drag when the option is taken away', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.Fit, minRows: 6, maxRows: 6, minRowHeight: 80 }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { value: 600 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    grid.api.calculateLayout();
    expect(grid.minSized.y).toBe(true);
    grid.dragInProgress = true;
    fixture.componentInstance.options.update(own => ({ ...own, minRowHeight: 0 }));
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(grid.minSized.y).toBe(false);
    expect(grid.el.classList.contains('gridster-scroll-y')).toBe(false);
    expect(grid.curRowHeight).toBe(50);
    grid.dragInProgress = false;
  });

  it('keeps rows that a rowHeightRatio makes lower as high as fits when a drag adds a row', () => {
    const grid = sized({ minRows: 6, maxRows: 12, rowHeightRatio: 0.5, minRowHeight: 40 });
    expect(grid.curRowHeight).toBe(40);
    grid.dragInProgress = true;
    grid.grid[0].$item().y = 7;
    grid.api.calculateLayout();
    // eight rows in 300 pixels: not the 18.75 of the ratio, and no scrolling before the end of the drag
    expect(grid.rows).toBe(8);
    expect(grid.curRowHeight).toBe(37.5);
    expect(grid.minSized.y).toBe(false);
    grid.dragInProgress = false;
  });

  it('takes the mobile layout below the breakpoint when it gets another grid type', () => {
    const fixture = TestBed.createComponent(PlacementGrid);
    fixture.componentInstance.items.set([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.componentInstance.options.update(own => ({
      ...own,
      gridType: GridType.Fit,
      minRows: 6,
      maxRows: 6,
      minRowHeight: 80,
      mobileBreakpoint: 590
    }));
    fixture.detectChanges();
    const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    let scrolls = false;
    Object.defineProperty(grid.el, 'offsetWidth', { value: 600 });
    Object.defineProperty(grid.el, 'offsetHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientHeight', { value: 300 });
    Object.defineProperty(grid.el, 'clientWidth', { get: () => (scrolls || grid.el.style.overflowY === 'scroll' ? 585 : 600) });
    grid.api.calculateLayout();
    scrolls = true;
    expect(grid.minSized.y).toBe(true);
    expect(grid.mobile).toBe(false);
    // a grid that scrolls has the width beside its scrollbar: 585 pixels, below the breakpoint
    fixture.componentInstance.options.update(own => ({ ...own, gridType: GridType.ScrollVertical }));
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(grid.mobile).toBe(true);
  });

  it('is for the fit grid type only', () => {
    const grid = sized({ gridType: GridType.ScrollVertical, minRowHeight: 500, minColWidth: 500 });
    expect(grid.curColWidth).toBe(100);
    expect(grid.el.classList.contains('gridster-scroll-x')).toBe(false);
  });
});
