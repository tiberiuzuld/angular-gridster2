import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()">
    @for (item of items(); track $index) {
      <gridster-item [item]="item" (itemPush)="pushes.push($event.place)" />
    }
  </gridster>`
})
class OptionsGrid {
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
    swap: false,
    draggable: { enabled: true, keyboard: true }
  });
  items = signal<GridsterItemConfig[]>([]);
  pushes: { x: number; y: number }[] = [];
}

/** the push a test runs with, see newPush */
let engine: GridsterConfig = {};
afterEach(() => (engine = {}));
let fixture: ComponentFixture<OptionsGrid>;
let grid: Gridster;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): GridsterItem[] {
  fixture = TestBed.createComponent(OptionsGrid);
  fixture.componentInstance.items.set(items);
  fixture.componentInstance.options.update(own => ({ ...own, ...engine, ...options, draggable: { ...own.draggable, ...options.draggable } }));
  fixture.detectChanges();
  grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
  return items.map(item => grid.grid.find(component => component.item() === item)!);
}

function press(item: GridsterItem, key: string): void {
  item.el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

const at = (item: GridsterItem): { x: number; y: number } => ({ x: item.$item().x, y: item.$item().y });

describe('the options of a drag', () => {
  it('moves the item only along the axis of draggable.axis', () => {
    const [down] = setup([{ x: 1, y: 1, cols: 1, rows: 1 }], { draggable: { axis: 'y' } });
    press(down, ' ');
    press(down, 'ArrowRight');
    press(down, 'ArrowDown');
    expect(at(down)).toEqual({ x: 1, y: 2 });
    press(down, 'Enter');

    const [across] = setup([{ x: 1, y: 1, cols: 1, rows: 1 }], { draggable: { axis: 'x' } });
    press(across, ' ');
    press(across, 'ArrowDown');
    press(across, 'ArrowRight');
    expect(at(across)).toEqual({ x: 2, y: 1 });
  });

  it('keeps the moving class off with draggable.movingClass false, with no transition still', () => {
    const [item] = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { draggable: { movingClass: false } });
    press(item, ' ');
    expect(item.el.classList.contains('gridster-item-moving')).toBe(false);
    expect(item.el.style.transition).toBe('none');
    press(item, 'Enter');
    expect(item.el.style.transition).toBe('');
    // an inline transition of the app comes back
    item.el.style.transition = 'transform 1s';
    press(item, ' ');
    expect(item.el.style.transition).toBe('none');
    press(item, 'Enter');
    expect(item.el.style.transition).toBe('transform 1s');

    // with the class, an inline transition of the app stays
    const [own] = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    own.el.style.transition = 'transform 1s';
    press(own, ' ');
    expect(own.el.classList.contains('gridster-item-moving')).toBe(true);
    press(own, 'Enter');
    expect(own.el.style.transition).toBe('transform 1s');
  });

  it('pushes an item that cannot be dragged when it says pushEnabled, and not one that says it cannot', () => {
    const [moved, fixed] = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false, pushEnabled: true }
    ]);
    press(moved, ' ');
    press(moved, 'ArrowRight');
    expect(at(moved)).toEqual({ x: 1, y: 0 });
    expect(at(fixed)).not.toEqual({ x: 1, y: 0 });

    const [mover, stays] = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1, pushEnabled: false }
    ]);
    press(mover, ' ');
    press(mover, 'ArrowRight');
    expect(at(stays)).toEqual({ x: 1, y: 0 });
    expect(at(mover)).toEqual({ x: 0, y: 0 });

    const [pusher, old] = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false }
    ]);
    press(pusher, ' ');
    press(pusher, 'ArrowRight');
    expect(at(old)).toEqual({ x: 1, y: 0 });
  });

  it('tells the app about each push while the drag goes on, and the way back', () => {
    const pushed = vi.fn();
    const [moved, other] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { itemPushCallback: pushed }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    const place = at(other);
    expect(place).not.toEqual({ x: 1, y: 0 });
    expect(pushed).toHaveBeenCalledOnce();
    expect(pushed).toHaveBeenCalledWith(other.item(), other, place);
    expect(fixture.componentInstance.pushes).toEqual([place]);
    // the item stays: no other report
    press(moved, 'ArrowDown');
    press(moved, 'ArrowUp');
    pushed.mockClear();
    press(moved, 'Escape');
    expect(pushed).toHaveBeenCalledWith(other.item(), other, { x: 1, y: 0 });
    expect(at(other)).toEqual({ x: 1, y: 0 });
  });

  it('pushes an item only to a place the app allows, and saves it there', () => {
    const pushed = vi.fn();
    const [moved, other] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      // not to the right of the other item, and not below it
      { itemPushCallback: pushed, itemValidateCallback: (item: GridsterItemConfig) => item.x < 2 && item.y < 1 }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    // the cell the moved item left
    expect(at(other)).toEqual({ x: 0, y: 0 });
    pushed.mockClear();
    press(moved, 'Enter');
    expect(at(other)).toEqual({ x: 0, y: 0 });
    expect(other.item()).toMatchObject({ x: 0, y: 0 });
    // it stays: no other report
    expect(pushed).not.toHaveBeenCalled();
  });

  for (const newPush of [false, true]) {
    it(`keeps an item with pushEnabled false from pushResizeItems${newPush ? ', with newPush' : ''}`, () => {
      engine = { newPush };
      const [resized, kept] = setup(
        [
          { x: 0, y: 0, cols: 1, rows: 1 },
          { x: 1, y: 0, cols: 2, rows: 1, pushEnabled: false }
        ],
        { pushItems: false, pushResizeItems: true, resizable: { enabled: true, keyboard: true } }
      );
      resized.el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', shiftKey: true, bubbles: true, cancelable: true }));
      press(resized, 'ArrowRight');
      expect(kept.$item()).toEqual(expect.objectContaining({ x: 1, cols: 2 }));
      expect(resized.$item().cols).toBe(1);

      // an item that cannot be dragged is still made smaller, as before pushEnabled
      const [grows, shrinks] = setup(
        [
          { x: 0, y: 0, cols: 1, rows: 1 },
          { x: 1, y: 0, cols: 2, rows: 1, dragEnabled: false }
        ],
        { pushItems: false, pushResizeItems: true, resizable: { enabled: true, keyboard: true } }
      );
      grows.el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', shiftKey: true, bubbles: true, cancelable: true }));
      press(grows, 'ArrowRight');
      expect(shrinks.$item()).toEqual(expect.objectContaining({ x: 2, cols: 1 }));
      expect(grows.$item().cols).toBe(2);
    });
  }

  it('tells nothing about a pushed item taken away during the drag', () => {
    const pushed = vi.fn();
    const [moved, other] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { itemPushCallback: pushed }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    pushed.mockClear();
    fixture.componentInstance.items.update(list => [list[0]]);
    fixture.detectChanges();
    expect(grid.grid).not.toContain(other);
    press(moved, 'Escape');
    expect(pushed).not.toHaveBeenCalled();
  });

  it('gives the place and size an item had before each change', () => {
    const changed = vi.fn();
    const [moved, other] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 2, rows: 1 }
      ],
      { itemChangeCallback: changed }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(changed).toHaveBeenCalledWith(moved.item(), moved, { x: 0, y: 0, cols: 1, rows: 1 });
    expect(changed).toHaveBeenCalledWith(other.item(), other, { x: 1, y: 0, cols: 2, rows: 1 });
    changed.mockClear();
    press(moved, ' ');
    press(moved, 'ArrowDown');
    press(moved, 'Enter');
    expect(changed).toHaveBeenCalledWith(moved.item(), moved, { x: 1, y: 0, cols: 1, rows: 1 });
    expect(moved.item()).toEqual(expect.objectContaining({ x: 1, y: 1 }));
  });

  it('gives the place the app gave to the item as the previous one of the next change', () => {
    const changed = vi.fn();
    const [moved] = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { itemChangeCallback: changed });
    fixture.componentInstance.items.set([{ x: 2, y: 2, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    press(moved, ' ');
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.calls[0][1]).toBe(moved);
    expect(changed.mock.calls[0][2]).toEqual({ x: 2, y: 2, cols: 1, rows: 1 });
  });

  it('drops over an item on the place the callback frees by its layers, and stacks the items by them', () => {
    // both on layer 1: the target goes under
    const over = vi.fn((source: GridsterItemConfig, target: GridsterItemConfig) => {
      target.layerIndex = 0;
    });
    const [moved, target] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1, layerIndex: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false, layerIndex: 1 }
      ],
      { allowMultiLayer: true, maxLayerIndex: 2, pushItems: false, draggable: { dropOverItems: true, dropOverItemsCallback: over } }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(over).toHaveBeenCalledWith(moved.item(), target.item(), grid);
    expect(moved.item()).toEqual(expect.objectContaining({ x: 1, y: 0, layerIndex: 1 }));
    fixture.detectChanges();
    expect(Number(moved.el.style.zIndex)).toBeGreaterThan(Number(target.el.style.zIndex));
  });

  it('keeps the item at the last free place when the callback changes no layer', () => {
    const over = vi.fn();
    const [stays] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false }
      ],
      { allowMultiLayer: true, maxLayerIndex: 2, pushItems: false, draggable: { dropOverItems: true, dropOverItemsCallback: over } }
    );
    press(stays, ' ');
    press(stays, 'ArrowRight');
    press(stays, 'Enter');
    expect(over).toHaveBeenCalledOnce();
    expect(stays.item()).toEqual(expect.objectContaining({ x: 0, y: 0 }));
  });

  it('drops a wide item over another at the edge of the grid on the cell of the collision', () => {
    const over = vi.fn((source: GridsterItemConfig, target: GridsterItemConfig) => {
      target.layerIndex = 0;
    });
    const [moved] = setup(
      [
        { x: 1, y: 1, cols: 2, rows: 1, layerIndex: 1 },
        { x: 2, y: 0, cols: 2, rows: 1, dragEnabled: false, layerIndex: 1 }
      ],
      { allowMultiLayer: true, maxLayerIndex: 2, pushItems: false, draggable: { dropOverItems: true, dropOverItemsCallback: over } }
    );
    const draggable = moved.drag as unknown as { left: number; top: number; calculateItemPosition(): void };
    press(moved, ' ');
    // the pointer in the last column: the wide item cannot start there, it stays in its own columns and goes up
    draggable.left = grid.positionXToPixels(3);
    draggable.top = grid.positionYToPixels(0);
    draggable.calculateItemPosition();
    press(moved, 'Enter');
    expect(over).toHaveBeenCalledOnce();
    expect(moved.item()).toEqual(expect.objectContaining({ x: 1, y: 0 }));
  });

  it('sends back the items pushed for the place it left when it drops on the place the callback frees', () => {
    const over = vi.fn((source: GridsterItemConfig, target: GridsterItemConfig) => {
      target.layerIndex = 0;
    });
    const [moved, pushed] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1, layerIndex: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, layerIndex: 1 },
        { x: 2, y: 0, cols: 1, rows: 1, dragEnabled: false, layerIndex: 1 }
      ],
      { allowMultiLayer: true, maxLayerIndex: 2, draggable: { dropOverItems: true, dropOverItemsCallback: over } }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    expect(at(moved)).toEqual({ x: 1, y: 0 });
    expect(at(pushed)).not.toEqual({ x: 1, y: 0 });
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(over).toHaveBeenCalledOnce();
    expect(moved.item()).toEqual(expect.objectContaining({ x: 2, y: 0 }));
    expect(pushed.item()).toEqual(expect.objectContaining({ x: 1, y: 0 }));
  });

  it('keeps the item where the preview showed it when the callback frees the place without a layer', () => {
    const [moved, target] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false }
      ],
      {
        allowMultiLayer: true,
        maxLayerIndex: 2,
        pushItems: false,
        draggable: {
          dropOverItems: true,
          dropOverItemsCallback: () => {
            target.$item().x = 3;
          }
        }
      }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(moved.item()).toEqual(expect.objectContaining({ x: 0, y: 0 }));
  });

  it('does not call dropOverItemsCallback without dropOverItems, or for a drag put back before', () => {
    const over = vi.fn();
    const [moved] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false }
      ],
      { pushItems: false, draggable: { dropOverItemsCallback: over } }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    press(moved, 'Enter');
    expect(over).not.toHaveBeenCalled();

    const [again] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, dragEnabled: false }
      ],
      { pushItems: false, draggable: { dropOverItems: true, dropOverItemsCallback: over } }
    );
    press(again, ' ');
    press(again, 'ArrowRight');
    press(again, 'Escape');
    // grabbed and dropped where it is
    press(again, ' ');
    press(again, 'Enter');
    expect(over).not.toHaveBeenCalled();
  });

  it('gives the place the app asked for as the previous one when the grid places a new item elsewhere', () => {
    const changed = vi.fn();
    const [, added] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 0, y: 0, cols: 1, rows: 1 }
      ],
      { itemChangeCallback: changed }
    );
    const call = changed.mock.calls.find(args => args[1] === added)!;
    expect(call[2]).toEqual({ x: 0, y: 0, cols: 1, rows: 1 });
    expect(added.item().x + added.item().y).toBeGreaterThan(0);
  });
});

describe('a drag with draggable.insertLine', () => {
  const column = (): GridsterItemConfig[] => [
    { x: 0, y: 0, cols: 1, rows: 1 },
    { x: 0, y: 1, cols: 1, rows: 1 },
    { x: 0, y: 2, cols: 1, rows: 1 }
  ];
  const insert: GridsterConfig = { pushItems: false, draggable: { insertLine: true } };
  const rows = (items: GridsterItem[]): number[] => items.map(item => item.item().y);
  const line = (): HTMLElement => grid.el.querySelector('gridster-preview')!;

  it('shows a line above the item it comes to from below, moves nothing, and inserts the item there on the drop', () => {
    const items = setup(column(), insert);
    const [first, second, third] = items;
    press(third, ' ');
    press(third, 'ArrowUp');
    expect(grid.insertLine).toEqual({ x: 0, y: 1, cols: 1, rows: 1, column: false });
    expect(line().classList.contains('gridster-preview-line')).toBe(true);
    expect(line().style.display).toBe('block');
    expect([at(first), at(second), at(third)]).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 }
    ]);
    press(third, 'ArrowUp');
    expect(grid.insertLine).toEqual({ x: 0, y: 0, cols: 1, rows: 1, column: false });
    press(third, 'Enter');
    expect(rows(items)).toEqual([1, 2, 0]);
    expect(grid.insertLine).toBeNull();
  });

  it('shows the line below the item it comes to from above, and moves the items under it down', () => {
    const items = setup(column(), insert);
    press(items[0], ' ');
    press(items[0], 'ArrowDown');
    expect(grid.insertLine).toEqual({ x: 0, y: 2, cols: 1, rows: 1, column: false });
    press(items[0], 'Enter');
    expect(rows(items)).toEqual([2, 1, 3]);
  });

  it('takes free cells as any drag, with the preview of the cells and no line', () => {
    const items = setup(column(), insert);
    press(items[0], ' ');
    press(items[0], 'ArrowRight');
    expect(grid.insertLine).toBeNull();
    expect(line().classList.contains('gridster-preview-line')).toBe(false);
    expect(at(items[0])).toEqual({ x: 1, y: 0 });
    // from the free cell onto an item again, and back off it
    press(items[0], 'ArrowDown');
    press(items[0], 'ArrowRight');
    expect(grid.insertLine).toBeNull();
    press(items[0], 'Enter');
    expect(items.map(at)).toEqual([
      { x: 2, y: 1 },
      { x: 0, y: 1 },
      { x: 0, y: 2 }
    ]);
  });

  it('shows the line before or after an item it comes to from the side, and moves the items there to the end of the row', () => {
    const row = (): GridsterItemConfig[] => [
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1 },
      { x: 2, y: 0, cols: 1, rows: 1 }
    ];
    const columns = (list: GridsterItem[]): number[] => list.map(item => item.item().x);
    // from the end of the row: before the item
    let items = setup(row(), insert);
    press(items[2], ' ');
    press(items[2], 'ArrowLeft');
    expect(grid.insertLine).toEqual({ x: 1, y: 0, cols: 1, rows: 1, column: true });
    expect(line().style.width).toBe('4px');
    expect(items.map(item => item.$item().x)).toEqual([0, 1, 2]);
    press(items[2], 'ArrowLeft');
    expect(grid.insertLine).toEqual({ x: 0, y: 0, cols: 1, rows: 1, column: true });
    press(items[2], 'Enter');
    expect(columns(items)).toEqual([1, 2, 0]);
    expect(items.every(item => item.item().y === 0)).toBe(true);

    // from the start of the row: after the item
    items = setup(row(), insert);
    press(items[0], ' ');
    press(items[0], 'ArrowRight');
    expect(grid.insertLine).toEqual({ x: 2, y: 0, cols: 1, rows: 1, column: true });
    press(items[0], 'Enter');
    expect(columns(items)).toEqual([2, 1, 3]);
  });

  it('inserts only the way pushDirections has: down with south, to the end of the row with east', () => {
    const pair = (): GridsterItemConfig[] => [
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1 }
    ];
    // from the side, in a grid that only moves items down: under the item
    let items = setup(pair(), { ...insert, pushDirections: { north: true, east: false, south: true, west: true } });
    press(items[0], ' ');
    press(items[0], 'ArrowRight');
    expect(grid.insertLine).toEqual({ x: 1, y: 1, cols: 1, rows: 1, column: false });
    press(items[0], 'Enter');
    expect(items.map(at)).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: 0 }
    ]);

    // from above, in a grid that only moves items to the end of the row: after the item
    items = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 0, y: 1, cols: 1, rows: 1 }
      ],
      { ...insert, pushDirections: { north: true, east: true, south: false, west: true } }
    );
    press(items[0], ' ');
    press(items[0], 'ArrowDown');
    expect(grid.insertLine).toEqual({ x: 1, y: 1, cols: 1, rows: 1, column: true });
    press(items[0], 'Enter');
    expect(items.map(at)).toEqual([
      { x: 1, y: 1 },
      { x: 0, y: 1 }
    ]);

    items = setup(pair(), { ...insert, pushDirections: { north: true, east: false, south: false, west: true } });
    press(items[0], ' ');
    press(items[0], 'ArrowRight');
    expect(grid.insertLine).toBeNull();
    press(items[0], 'Enter');
    expect(items.map(at)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 }
    ]);
  });

  it('leaves the item where it was when the items under the line have no room to move down', () => {
    const items = setup(column(), { ...insert, maxRows: 3, minRows: 3 });
    press(items[0], ' ');
    press(items[0], 'ArrowDown');
    press(items[0], 'Enter');
    expect(rows(items)).toEqual([0, 1, 2]);
  });

  it('shows no line over an item that cannot be pushed, and none after Escape', () => {
    const fixed = column();
    fixed[1].dragEnabled = false;
    const items = setup(fixed, insert);
    press(items[0], ' ');
    press(items[0], 'ArrowDown');
    expect(grid.insertLine).toBeNull();
    press(items[0], 'Enter');
    expect(rows(items)).toEqual([0, 1, 2]);

    const again = setup(column(), insert);
    press(again[2], ' ');
    press(again[2], 'ArrowUp');
    press(again[2], 'Escape');
    expect(grid.insertLine).toBeNull();
    expect(rows(again)).toEqual([0, 1, 2]);
  });

  it('does not push or swap during the drag in a grid that does both', () => {
    const items = setup(column(), { pushItems: true, swap: true, draggable: { insertLine: true } });
    press(items[2], ' ');
    press(items[2], 'ArrowUp');
    expect(items.map(item => item.$item().y)).toEqual([0, 1, 2]);
    expect(fixture.componentInstance.pushes).toEqual([]);
    press(items[2], 'Enter');
    expect(rows(items)).toEqual([0, 2, 1]);
  });

  it('inserts a wide item above all the items under the line', () => {
    const items = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 2 },
        { x: 0, y: 2, cols: 2, rows: 1 }
      ],
      insert
    );
    press(items[2], ' ');
    press(items[2], 'ArrowUp');
    press(items[2], 'ArrowUp');
    expect(grid.insertLine).toEqual({ x: 0, y: 0, cols: 2, rows: 1, column: false });
    press(items[2], 'Enter');
    expect(items.map(item => [item.item().x, item.item().y])).toEqual([
      [0, 1],
      [1, 1],
      [0, 0]
    ]);
  });
});

describe('dragGrowThreshold (#387)', () => {
  /** drags the one item of a grid of two rows, which is in the last of them, down by a part of a cell */
  function dragDown(pixels: number, options: GridsterConfig): { rows: number; y: number; saved: number } {
    const [item] = setup([{ x: 0, y: 1, cols: 1, rows: 1 }], { minRows: 2, maxRows: 5, ...options });
    const from = { clientX: item.left + 10, clientY: item.top + 10 };
    item.el.dispatchEvent(new MouseEvent('mousedown', from));
    document.dispatchEvent(new MouseEvent('mousemove', from));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: from.clientX, clientY: from.clientY + pixels }));
    const during = { rows: grid.rows, y: item.$item().y };
    document.dispatchEvent(new MouseEvent('mouseup'));
    return { ...during, saved: item.item().y };
  }

  it('adds a row as the item takes cells in it, by default', () => {
    expect(dragDown(40, {})).toEqual({ rows: 2, y: 1, saved: 1 });
    expect(dragDown(60, {})).toEqual({ rows: 3, y: 2, saved: 2 });
  });

  it('adds the row as soon as the item is past the last one with 0, and places the item as before', () => {
    expect(dragDown(10, { dragGrowThreshold: 0 })).toEqual({ rows: 3, y: 1, saved: 1 });
    expect(dragDown(60, { dragGrowThreshold: 0 })).toEqual({ rows: 3, y: 2, saved: 2 });
  });

  it('adds the row once the item is past the last one by the part of a cell given', () => {
    expect(dragDown(20, { dragGrowThreshold: 0.25 }).rows).toBe(2);
    expect(dragDown(30, { dragGrowThreshold: 0.25 }).rows).toBe(3);
  });

  it('adds no row past maxRows, and none for an item that is not past the end', () => {
    expect(dragDown(30, { dragGrowThreshold: 0, maxRows: 2 }).rows).toBe(2);
    expect(dragDown(-30, { dragGrowThreshold: 0 }).rows).toBe(2);
  });

  it('adds a column the same way', () => {
    const [item] = setup([{ x: 1, y: 0, cols: 1, rows: 1 }], { minCols: 2, maxCols: 5, dragGrowThreshold: 0 });
    const from = { clientX: item.left + 10, clientY: item.top + 10 };
    item.el.dispatchEvent(new MouseEvent('mousedown', from));
    document.dispatchEvent(new MouseEvent('mousemove', from));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: from.clientX + 10, clientY: from.clientY }));
    expect(grid.columns).toBe(3);
    expect(item.$item().x).toBe(1);
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(grid.columns).toBe(2);
  });
});
