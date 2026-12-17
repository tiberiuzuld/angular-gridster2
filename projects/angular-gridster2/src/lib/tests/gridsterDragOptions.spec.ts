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

let fixture: ComponentFixture<OptionsGrid>;
let grid: Gridster;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): GridsterItem[] {
  fixture = TestBed.createComponent(OptionsGrid);
  fixture.componentInstance.items.set(items);
  fixture.componentInstance.options.update(own => ({ ...own, ...options, draggable: { ...own.draggable, ...options.draggable } }));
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

  it('tells the app about a pushed item the drop sends back', () => {
    const pushed = vi.fn();
    const [moved, other] = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      // the place the push gives to the other item is not valid
      { itemPushCallback: pushed, itemValidateCallback: (item: GridsterItemConfig) => item.x < 2 && item.y < 1 }
    );
    press(moved, ' ');
    press(moved, 'ArrowRight');
    const shown = at(other);
    expect(shown).not.toEqual({ x: 1, y: 0 });
    pushed.mockClear();
    press(moved, 'Enter');
    expect(at(other)).not.toEqual(shown);
    expect(pushed).toHaveBeenCalledWith(other.item(), other, at(other));
  });

  it('keeps an item with pushEnabled false from pushResizeItems', () => {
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
