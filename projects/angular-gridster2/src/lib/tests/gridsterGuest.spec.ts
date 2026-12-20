import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterDraggable } from '../gridsterDraggable';
import { GridsterGuest } from '../gridsterGuest';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()">
    @for (item of items(); track item.id) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class GuestGrid {
  options = signal<GridsterConfig>({
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 4,
    maxCols: 4,
    minRows: 4,
    maxRows: 4,
    pushItems: true,
    draggable: { enabled: true }
  });
  items = signal<GridsterItemConfig[]>([]);
}

describe('an item dragged over a grid it is not in', () => {
  let fixture: ComponentFixture<GuestGrid>;
  let grid: Gridster;
  const pointer = { clientX: 0, clientY: 0 };

  function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): void {
    fixture = TestBed.createComponent(GuestGrid);
    fixture.componentInstance.items.set(items);
    fixture.componentInstance.options.update(own => ({ ...own, ...options }));
    fixture.detectChanges();
    grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    grid.api.calculateLayout();
    fixture.detectChanges();
  }

  /** where the grid shows each of its items */
  const shown = (): string =>
    grid.grid
      .map(item => `${item.item().id}:${item.$item().x},${item.$item().y}`)
      .sort()
      .join(' ');
  const two = (): GridsterItemConfig[] => [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 0, y: 1, cols: 1, rows: 1 }
  ];
  const guestIn = (): GridsterGuest => new GridsterGuest(grid, { x: 0, y: 0, cols: 1, rows: 1 });

  it('takes a free place without moving an item, and shows it', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 3, y: 3 }, pointer);
    expect(guest.placed).toBe(true);
    expect(shown()).toBe('1:0,0 2:0,1');
    expect(grid.movingItem).toBe(guest.item);
    expect(grid.dragInProgress).toBe(true);
    guest.leave();
  });

  it('pushes the items under it, which keep off its cells, and puts them back when it leaves', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 3, y: 0 }, pointer);
    guest.moveTo({ x: 1, y: 0 }, pointer);
    expect(guest.placed).toBe(true);
    expect(guest.item.x).toBe(1);
    const moved = grid.grid.find(item => item.item().id === 1)!.$item();
    expect(moved.x !== 0 || moved.y !== 0).toBe(true);
    expect(grid.checkCollision(guest.item)).toBe(false);
    guest.leave();
    expect(shown()).toBe('1:0,0 2:0,1');
    expect(grid.movingItem).toBeNull();
    expect(grid.guest).toBeNull();
    expect(grid.dragInProgress).toBe(false);
  });

  it('keeps the pushed items where they are on a drop, and gives the place', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 1, y: 0 }, pointer);
    const ended = guest.end();
    expect(ended.place).toEqual({ x: 1, y: 0, cols: 1, rows: 1 });
    ended.keep();
    const first = fixture.componentInstance.items()[0];
    expect(first.x !== 0 || first.y !== 0).toBe(true);
    expect(grid.dragInProgress).toBe(false);
    // settled once
    ended.undo();
    expect(shown()).not.toContain('1:0,0');
  });

  it('takes no call of the api from the drop until the pushed items are kept or back', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 1, y: 0 }, pointer);
    const ended = guest.end();
    expect(grid.api.canPlace({ x: 3, y: 3, cols: 1, rows: 1 }).reason).toBe('busy');
    ended.undo();
    expect(grid.api.canPlace({ x: 3, y: 3, cols: 1, rows: 1 }).ok).toBe(true);
  });

  it('lets the target grid go when the dragged item is gone before the stop callback decides', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 1, y: 0 }, pointer);
    const ended = guest.end();
    // the drop waits for the callback, see GridsterDraggable.settleDrop()
    const item = { $item: () => ({}), item: () => ({}), gridster: grid } as unknown as GridsterItem;
    const draggable = new GridsterDraggable(item, grid, grid.zone, grid.cdRef);
    (draggable as unknown as { dropped: unknown }).dropped = { target: grid, place: ended.place, keep: ended.keep, undo: ended.undo };
    draggable.destroy();
    expect(shown()).toBe('1:0,0 2:0,1');
    expect(grid.api.canPlace({ x: 3, y: 3, cols: 1, rows: 1 }).ok).toBe(true);
  });

  it('puts the pushed items back when the drop is undone', () => {
    setup(two());
    const guest = guestIn();
    guest.moveTo({ x: 1, y: 0 }, pointer);
    guest.end().undo();
    expect(shown()).toBe('1:0,0 2:0,1');
    expect(fixture.componentInstance.items()[0]).toEqual({ id: 1, x: 0, y: 0, cols: 2, rows: 1 });
  });

  it('has no place over an item that cannot be pushed, and keeps the last one it had', () => {
    setup([{ id: 1, x: 0, y: 0, cols: 2, rows: 1, dragEnabled: false }]);
    let guest = guestIn();
    guest.moveTo({ x: 0, y: 0 }, pointer);
    expect(guest.placed).toBe(false);
    expect(grid.movingItem).toBeNull();
    expect(guest.end().place).toBeNull();
    guest = guestIn();
    guest.moveTo({ x: 2, y: 0 }, pointer);
    guest.moveTo({ x: 1, y: 0 }, pointer);
    expect(guest.end().place).toEqual({ x: 2, y: 0, cols: 1, rows: 1 });
  });

  it('pushes nothing without pushItems', () => {
    setup(two(), { pushItems: false });
    const guest = guestIn();
    guest.moveTo({ x: 1, y: 0 }, pointer);
    expect(guest.placed).toBe(false);
    expect(shown()).toBe('1:0,0 2:0,1');
    guest.leave();
  });
});
