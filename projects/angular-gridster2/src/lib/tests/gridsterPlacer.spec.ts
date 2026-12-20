import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { roomIn } from '../gridsterDragOut';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';
import { GridsterPush } from '../gridsterPush';
import { GridsterSwap } from '../gridsterSwap';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options">
    @for (item of items(); track item) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class Host {
  options: GridsterConfig = {};
  items = signal<GridsterItemConfig[]>([]);
}

const at = (x: number, y: number, cols = 1, rows = 1, more = {}): GridsterItemConfig => ({ x, y, cols, rows, ...more });

/** places items from code, and the items in the way make room (#331) */
describe('updateItem, addItem and canPlace of the api', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let grid: Gridster;

  function make(items: GridsterItemConfig[], options: GridsterConfig = {}, withList = true): void {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    host.items.set(items);
    host.options = {
      gridType: GridType.Fixed,
      fixedColWidth: 50,
      fixedRowHeight: 50,
      margin: 0,
      mobileBreakpoint: 0,
      minCols: 6,
      maxCols: 6,
      minRows: 6,
      maxRows: 20,
      disableWarnings: true,
      ...(withList ? { items: host.items } : {}),
      ...options
    };
    fixture.detectChanges();
    grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
    grid.api.calculateLayout();
    fixture.detectChanges();
  }

  const places = (): string[] => host.items().map(item => `${item.x},${item.y} ${item.cols}x${item.rows}`);
  const overlaps = (): boolean => grid.grid.some(item => !!grid.findItemWithItem(item.$item()));

  it('resizes an item and pushes those in its way, in a grid without pushItems', () => {
    make([at(0, 0), at(0, 1)]);
    const [first, second] = host.items();
    const result = grid.api.updateItem(first, { rows: 2 });
    expect(result).toEqual({
      ok: true,
      reason: null,
      place: at(0, 0, 1, 2),
      moved: [{ item: second, from: { x: 0, y: 1 }, to: { x: 0, y: 2 } }]
    });
    expect(result.moved[0].item).toBe(second);
    expect(places()).toEqual(['0,0 1x2', '0,2 1x1']);
    expect(overlaps()).toBe(false);
  });

  it('pushes to the side an item grows to, or the way asked', () => {
    make([at(0, 0), at(1, 0)]);
    const [first] = host.items();
    grid.api.updateItem(first, { cols: 2 });
    expect(places()).toEqual(['0,0 2x1', '2,0 1x1']);
    grid.api.updateItem(first, { cols: 3 }, { direction: 'down' });
    expect(places()).toEqual(['0,0 3x1', '2,1 1x1']);
  });

  it('moves an item to the cell of another one', () => {
    make([at(0, 0), at(3, 3)]);
    expect(grid.api.updateItem(host.items()[0], { x: 3, y: 3 }).ok).toBe(true);
    expect(places()[0]).toBe('3,3 1x1');
    expect(overlaps()).toBe(false);
  });

  it('calls itemChangeCallback for each item it changed', () => {
    const itemChangeCallback = vi.fn();
    make([at(0, 0), at(0, 1), at(4, 4)], { itemChangeCallback });
    itemChangeCallback.mockClear();
    grid.api.updateItem(host.items()[0], { rows: 2 });
    expect(itemChangeCallback.mock.calls.map(call => call[0])).toEqual([host.items()[0], host.items()[1]]);
  });

  it('changes nothing when there is no room', () => {
    make([at(0, 0), at(0, 1)], { minCols: 1, maxCols: 1, minRows: 2, maxRows: 2 });
    const result = grid.api.updateItem(host.items()[0], { rows: 2 });
    expect(result).toEqual({ ok: false, reason: 'noRoom', place: null, moved: [] });
    expect(places()).toEqual(['0,0 1x1', '0,1 1x1']);
    expect(grid.grid.map(item => item.$item().rows)).toEqual([1, 1]);
  });

  it('refuses a place outside the grid, a part of a cell, and one itemValidateCallback does not allow', () => {
    make([at(0, 0)], { itemValidateCallback: item => item.x !== 2 });
    const [item] = host.items();
    for (const change of [{ x: 6 }, { x: -1 }, { x: 0.5 }, { x: 2 }]) {
      expect(grid.api.updateItem(item, change).reason).toBe('notAllowed');
    }
    expect(places()).toEqual(['0,0 1x1']);
  });

  it('leaves an item that cannot be pushed in place', () => {
    make([at(0, 0), at(0, 1, 1, 1, { pushEnabled: false })]);
    expect(grid.api.updateItem(host.items()[0], { rows: 2 }).reason).toBe('noRoom');
    expect(places()).toEqual(['0,0 1x1', '0,1 1x1']);
  });

  it('says when the item is not in the grid, and when an item is being dragged', () => {
    make([at(0, 0)]);
    expect(grid.api.updateItem(at(0, 0), { x: 1 }).reason).toBe('notFound');
    grid.dragInProgress = true;
    expect(grid.api.updateItem(host.items()[0], { x: 1 }).reason).toBe('busy');
    grid.dragInProgress = false;
    expect(grid.api.updateItem(host.items()[0], { x: 1 }).ok).toBe(true);
  });

  it('refuses a call from a callback of another one', () => {
    let inner: string | null | undefined;
    make([at(0, 0)], { itemValidateCallback: () => true });
    grid.options().itemValidateCallback = () => {
      inner ??= grid.api.updateItem(host.items()[0], { x: 3 }).reason;
      return true;
    };
    expect(grid.api.updateItem(host.items()[0], { x: 1 }).ok).toBe(true);
    expect(inner).toBe('busy');
    expect(places()).toEqual(['1,0 1x1']);
  });

  it('adds an item at a taken place, into the list of the grid (#318)', () => {
    make([at(0, 0, 2, 2), at(2, 0)]);
    const item = at(0, 0);
    expect(grid.api.addItem(item).ok).toBe(true);
    fixture.detectChanges();
    expect(host.items()[2]).toBe(item);
    expect(places()).toEqual(['0,1 2x2', '2,0 1x1', '0,0 1x1']);
    expect(grid.grid.length).toBe(3);
    expect(grid.arriving).toEqual([]);
    expect(overlaps()).toBe(false);
  });

  it('adds an item without a place at the first free one', () => {
    make([at(0, 0)]);
    const result = grid.api.addItem({ cols: 2, rows: 1 } as GridsterItemConfig);
    expect(result.place).toEqual(at(1, 0, 2, 1));
    expect(result.moved).toEqual([]);
  });

  it('adds several items in a row at the same place', () => {
    make([at(0, 0)]);
    for (let i = 0; i < 3; i++) {
      expect(grid.api.addItem(at(0, 0)).ok).toBe(true);
    }
    TestBed.tick();
    expect(grid.grid.length).toBe(4);
    expect(places()[3]).toBe('0,0 1x1');
    expect(overlaps()).toBe(false);
  });

  it('makes room for an item the app adds itself, when the grid does not know the list', () => {
    make([at(0, 0)], {}, false);
    const item = at(0, 0);
    expect(grid.api.addItem(item).ok).toBe(true);
    expect(host.items().length).toBe(1);
    host.items.update(items => [...items, item]);
    fixture.detectChanges();
    expect(places()).toEqual(['0,1 1x1', '0,0 1x1']);
    expect(overlaps()).toBe(false);
  });

  it('lets go of the cells of a new item that does not come', () => {
    vi.useFakeTimers();
    try {
      make([], {}, false);
      grid.api.addItem(at(0, 0));
      expect(grid.arriving.length).toBe(1);
      vi.advanceTimersByTime(1000);
      expect(grid.arriving).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not add an item that is in the grid', () => {
    make([at(0, 0)]);
    expect(grid.api.addItem(host.items()[0]).reason).toBe('notAllowed');
    expect(host.items().length).toBe(1);
  });

  it('tells what would happen, and changes nothing', () => {
    const itemChangeCallback = vi.fn();
    const itemPushCallback = vi.fn();
    make([at(0, 0), at(0, 1)], { itemChangeCallback, itemPushCallback });
    itemChangeCallback.mockClear();
    const [first, second] = host.items();
    expect(grid.api.canPlace(first, { rows: 2 }).moved).toEqual([{ item: second, from: { x: 0, y: 1 }, to: { x: 0, y: 2 } }]);
    expect(grid.api.canPlace(at(0, 0)).ok).toBe(true);
    expect(grid.api.canPlace(first, { x: 9 }).reason).toBe('notAllowed');
    expect(places()).toEqual(['0,0 1x1', '0,1 1x1']);
    expect(grid.grid.map(item => item.$item().y)).toEqual([0, 1]);
    expect(grid.guest).toBeNull();
    expect(itemChangeCallback).not.toHaveBeenCalled();
    expect(itemPushCallback).not.toHaveBeenCalled();
  });

  it('pushes through a full grid of 150 items while there is room below', () => {
    const items = Array.from({ length: 150 }, (_, i) => at(i % 6, Math.floor(i / 6)));
    make(items, { maxRows: 1000 });
    expect(grid.api.updateItem(items[0], { cols: 6, rows: 3 }, { direction: 'down' }).ok).toBe(true);
    expect(overlaps()).toBe(false);
  });

  it('adds several items in a row to a list the app keeps, with nothing rendered in between', () => {
    make([], {}, false);
    const added = [at(0, 0), at(0, 0), at(0, 0)];
    for (const item of added) {
      expect(grid.api.addItem(item).ok).toBe(true);
    }
    expect(new Set(added.map(item => `${item.x},${item.y}`)).size).toBe(3);
    const wanted = added.map(item => ({ ...item }));
    host.items.set(added);
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(host.items()).toEqual(wanted);
    expect(grid.arriving).toEqual([]);
  });

  it('changes an item that was just added and is not rendered yet', () => {
    make([]);
    const item = at(0, 0);
    grid.api.addItem(item);
    expect(grid.api.addItem(item).reason).toBe('notAllowed');
    expect(grid.api.updateItem(item, { x: 3 }).ok).toBe(true);
    fixture.detectChanges();
    expect(places()).toEqual(['3,0 1x1']);
  });

  it('keeps the cells of a new item when the grid is compacted before it is rendered', () => {
    make([at(0, 0)], { compactType: 'compactGrid' });
    const item = at(0, 0);
    expect(grid.api.addItem(item).ok).toBe(true);
    grid.api.calculateLayout();
    expect(item).toEqual(at(0, 0));
    expect(grid.checkCollision(grid.arriving[0].$item())).toBe(false);
  });

  it('takes no call before the first items are in the grid, as in initCallback', () => {
    let reason: string | null = '';
    make([at(0, 0, 2, 2)], { initCallback: (_, api) => (reason = api.addItem(at(0, 0)).reason) });
    expect(reason).toBe('busy');
    expect(places()).toEqual(['0,0 2x2']);
  });

  it('takes no call after the grid is gone', () => {
    make([at(0, 0)]);
    const { api } = grid;
    fixture.destroy();
    expect(api.addItem(at(0, 0)).reason).toBe('busy');
  });

  it('takes no call while a drop is being saved or undone', () => {
    make([at(0, 0)]);
    let reason: string | null = '';
    grid.settle(() => (reason = grid.api.updateItem(host.items()[0], { x: 1 }).reason));
    expect(reason).toBe('busy');
    expect(grid.api.updateItem(host.items()[0], { x: 1 }).ok).toBe(true);
  });

  it('has saved all the items when a callback of the app throws', () => {
    make([at(0, 0), at(0, 1)]);
    grid.options().itemChangeCallback = () => {
      throw new Error('of the app');
    };
    expect(() => grid.api.updateItem(host.items()[0], { rows: 2 })).toThrow('of the app');
    expect(places()).toEqual(['0,0 1x2', '0,2 1x1']);
    expect(grid.grid.map(item => item.$item().y)).toEqual([0, 2]);
  });

  it('gives a new item the default size, and one within its limits', () => {
    make([], { defaultItemCols: 2, defaultItemRows: 3 });
    expect(grid.api.canPlace(at(0, 0, -1, -1)).place).toEqual(at(0, 0, 2, 3));
    expect(grid.api.canPlace({ x: 0, y: 0, minItemCols: 4 } as GridsterItemConfig).place).toEqual(at(0, 0, 4, 3));
  });

  it('reads an item whose fields are getters of a class (#615)', () => {
    class Widget {
      data = at(3, 2, 2, 2);
      get x(): number {
        return this.data.x;
      }
      set x(x: number) {
        this.data.x = x;
      }
      get y(): number {
        return this.data.y;
      }
      set y(y: number) {
        this.data.y = y;
      }
      get cols(): number {
        return this.data.cols;
      }
      set cols(cols: number) {
        this.data.cols = cols;
      }
      get rows(): number {
        return this.data.rows;
      }
      set rows(rows: number) {
        this.data.rows = rows;
      }
    }
    make([]);
    const item = new Widget() as unknown as GridsterItemConfig;
    expect(grid.api.addItem(item).place).toEqual(at(3, 2, 2, 2));
    expect(host.items()[0]).toBe(item);
  });

  it('keeps an item that is not rendered yet in place when another one is dragged over it', () => {
    make([at(0, 0)], { pushItems: true, swap: true }, false);
    const added = at(2, 0);
    grid.api.addItem(added);
    const $item = grid.grid[0].$item();
    grid.dragInProgress = true;
    $item.x = 2;
    const push = new GridsterPush(grid.grid[0]);
    expect(push.pushItems(push.fromWest)).toBe(false);
    const swap = new GridsterSwap(grid.grid[0]);
    expect(() => swap.swapItems()).not.toThrow();
    expect(added).toEqual(at(2, 0));
    expect(grid.arriving[0].$item().x).toBe(2);
    $item.x = 0;
    grid.dragInProgress = false;
  });

  it('does not report a change when the item has that place already', () => {
    const itemChangeCallback = vi.fn();
    make([at(0, 0)], { itemChangeCallback });
    itemChangeCallback.mockClear();
    expect(grid.api.updateItem(host.items()[0], { x: 0, y: 0 }).ok).toBe(true);
    expect(itemChangeCallback).not.toHaveBeenCalled();
  });

  it('changes nothing when the list cannot be written to', () => {
    const items = [at(0, 0)];
    make(items, { items: Object.freeze([...items]) as GridsterItemConfig[] });
    expect(() => grid.api.addItem(at(0, 0))).toThrow(TypeError);
    expect(places()).toEqual(['0,0 1x1']);
    expect(grid.grid[0].$item().y).toBe(0);
    expect(grid.arriving).toEqual([]);
    expect(grid.guest).toBeNull();
  });

  it('closes the gap for a new item that does not come', () => {
    vi.useFakeTimers();
    try {
      make([at(0, 0)], { compactType: 'compactUp' }, false);
      vi.advanceTimersByTime(200);
      grid.api.addItem(at(0, 0));
      vi.advanceTimersByTime(200);
      expect(places()).toEqual(['0,1 1x1']);
      vi.advanceTimersByTime(1000);
      expect(places()).toEqual(['0,0 1x1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives an item dropped with its group no cells of one that is not rendered yet', () => {
    make([], {}, false);
    grid.api.addItem(at(0, 0));
    expect(roomIn(grid, at(0, 0), [])).toEqual(at(1, 0));
  });

  it('refuses a read-only item when the app adds it to its list itself', () => {
    make([], {}, false);
    expect(grid.api.addItem(Object.freeze(at(0, 0))).reason).toBe('notAllowed');
  });

  it('keeps the cells of a new item from another item at the same place, with the items option', () => {
    make([]);
    const added = at(0, 0);
    grid.api.addItem(added);
    grid.placer.arrived(at(0, 0));
    expect(grid.arriving.map(item => item.item())).toEqual([added]);
  });

  it('pushes up the items in the way of an item moved up, as a drag does', () => {
    make([at(0, 1), at(0, 3)]);
    expect(grid.api.updateItem(host.items()[1], { y: 1 }).ok).toBe(true);
    expect(places()).toEqual(['0,0 1x1', '0,1 1x1']);
    // and another way when there is no room above
    expect(grid.api.updateItem(host.items()[1], { y: 0 }).ok).toBe(true);
    expect(places()[1]).toBe('0,0 1x1');
    expect(overlaps()).toBe(false);
  });
});
