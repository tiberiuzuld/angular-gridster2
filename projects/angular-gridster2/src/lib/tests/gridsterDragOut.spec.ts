import { signal } from '@angular/core';

import { Gridster } from '../gridster';
import { GridsterConfig } from '../gridsterConfig';
import { moveToGrid } from '../gridsterDragOut';
import { GridsterItemConfig } from '../gridsterItemConfig';

/** all a move between two lists needs of a grid */
function gridWith(options: GridsterConfig): { grid: Gridster; checked: () => number } {
  let checked = 0;
  const grid = { options: () => options, cdRef: { markForCheck: () => checked++ } } as unknown as Gridster;
  return { grid, checked: () => checked };
}

describe('moving an item dropped on another grid between the lists of the grids', () => {
  const place = { x: 3, y: 2, cols: 2, rows: 1 };

  it('takes the item out of one array and adds it to the other, at its new place, and has the templates checked', () => {
    const item: GridsterItemConfig = { id: 1, x: 0, y: 0, cols: 2, rows: 1 };
    const other: GridsterItemConfig = { id: 2, x: 2, y: 0, cols: 1, rows: 1 };
    const first = [item, other];
    const second: GridsterItemConfig[] = [];
    const from = gridWith({ items: first });
    const to = gridWith({ items: second });
    expect(moveToGrid(item, place, from.grid, to.grid)).toBe(true);
    expect(first).toEqual([other]);
    expect(second).toEqual([item]);
    expect(item).toEqual({ id: 1, x: 3, y: 2, cols: 2, rows: 1 });
    expect([from.checked(), to.checked()]).toEqual([1, 1]);
  });

  it('gives signals new arrays', () => {
    const item: GridsterItemConfig = { id: 1, x: 0, y: 0, cols: 2, rows: 1 };
    const first = signal<GridsterItemConfig[]>([item]);
    const second = signal<GridsterItemConfig[]>([]);
    const before = [first(), second()];
    expect(moveToGrid(item, place, gridWith({ items: first }).grid, gridWith({ items: second }).grid)).toBe(true);
    expect(first()).toEqual([]);
    expect(second()).toEqual([item]);
    expect(first()).not.toBe(before[0]);
    expect(second()).not.toBe(before[1]);
    expect(before[0]).toEqual([item]);
  });

  it('moves between an array and a signal', () => {
    const item: GridsterItemConfig = { id: 1, x: 0, y: 0, cols: 2, rows: 1 };
    const first = [item];
    const second = signal<GridsterItemConfig[]>([]);
    expect(moveToGrid(item, place, gridWith({ items: first }).grid, gridWith({ items: second }).grid)).toBe(true);
    expect(first).toEqual([]);
    expect(second()).toEqual([item]);
  });

  it('leaves the item to the app when one of the grids gives no list', () => {
    const item: GridsterItemConfig = { id: 1, x: 0, y: 0, cols: 2, rows: 1 };
    const first = [item];
    expect(moveToGrid(item, place, gridWith({ items: first }).grid, gridWith({}).grid)).toBe(false);
    expect(moveToGrid(item, place, gridWith({}).grid, gridWith({ items: first }).grid)).toBe(false);
    expect(first).toEqual([item]);
    expect(item.x).toBe(0);
  });
});
