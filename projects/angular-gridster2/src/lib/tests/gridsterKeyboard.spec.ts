import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { CompactType, DirTypes, GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()">
    @for (item of items; track item) {
      <gridster-item [item]="item" [attr.tabindex]="item['tabindex']"><button>content</button></gridster-item>
    }
  </gridster>`
})
class KeyboardGrid {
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
    draggable: { enabled: true, keyboard: true }
  });
  items: GridsterItemConfig[] = [];
}

let fixture: ComponentFixture<KeyboardGrid>;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): Gridster {
  fixture = TestBed.createComponent(KeyboardGrid);
  fixture.componentInstance.items = items;
  fixture.componentInstance.options.update(own => ({ ...own, ...options, draggable: { ...own.draggable, ...options.draggable } }));
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
  return grid;
}

function turnKeyboardOff(): void {
  fixture.componentInstance.options.update(options => ({ ...options, draggable: { ...options.draggable, keyboard: false } }));
  fixture.detectChanges();
}

function press(el: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

function announcer(): string {
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('.gridster-announcer')?.textContent.trim() ?? '';
}

describe('dragging with the keyboard', () => {
  it('makes the items that can be dragged focusable only when the option is on, keeping a tabindex of the app', () => {
    const grid = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1, tabindex: '-1' },
      { x: 2, y: 0, cols: 1, rows: 1, dragEnabled: false }
    ]);
    const [own, app, fixed] = grid.grid.map(item => item.el);
    expect(own.getAttribute('tabindex')).toBe('0');
    expect(app.getAttribute('tabindex')).toBe('-1');
    expect(fixed.hasAttribute('tabindex')).toBe(false);
    expect(fixture.nativeElement.querySelector('.gridster-announcer').getAttribute('aria-live')).toBe('assertive');

    turnKeyboardOff();
    expect(own.hasAttribute('tabindex')).toBe(false);
    expect(app.getAttribute('tabindex')).toBe('-1');
    expect(fixture.nativeElement.querySelector('.gridster-announcer')).toBeNull();
    const event = press(own, ' ');
    expect(grid.dragInProgress).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it('grabs with Space, moves by a cell with the arrow keys and drops with Enter', () => {
    const start = vi.fn();
    const changed = vi.fn();
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { draggable: { start }, itemChangeCallback: changed });
    const item = grid.grid[0];
    const grab = press(item.el, ' ');
    expect(grab.defaultPrevented).toBe(true);
    expect(grid.dragInProgress).toBe(true);
    expect(item.el.classList).toContain('gridster-item-moving');
    expect(start).toHaveBeenCalledWith(item.item(), item, grab);
    expect(announcer()).toBe('Grabbed at column 1, row 1. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.');

    expect(press(item.el, 'ArrowRight').defaultPrevented).toBe(true);
    press(item.el, 'ArrowDown');
    press(item.el, 'ArrowDown');
    expect(item.$item()).toMatchObject({ x: 1, y: 2 });
    expect(item.item()).toMatchObject({ x: 0, y: 0 });
    expect(announcer()).toBe('Moved to column 2, row 3.');

    press(item.el, 'Enter');
    expect(grid.dragInProgress).toBe(false);
    expect(item.el.classList).not.toContain('gridster-item-moving');
    expect(item.item()).toMatchObject({ x: 1, y: 2 });
    expect(changed).toHaveBeenCalledOnce();
    expect(announcer()).toBe('Dropped at column 2, row 3.');
  });

  it('pushes the items in the way, and puts everything back on Escape', () => {
    const grid = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    const [moved, other] = grid.grid;
    press(moved.el, 'Enter');
    press(moved.el, 'ArrowRight');
    expect(moved.$item()).toMatchObject({ x: 1, y: 0 });
    expect(other.$item().x).not.toBe(1);

    press(moved.el, 'Escape');
    expect(grid.dragInProgress).toBe(false);
    expect(moved.$item()).toMatchObject({ x: 0, y: 0 });
    expect(other.$item()).toMatchObject({ x: 1, y: 0 });
    expect(moved.item()).toMatchObject({ x: 0, y: 0 });
    expect(announcer()).toBe('Move cancelled, back at column 1, row 1.');
  });

  it('keeps the item in its cell when it cannot move further', () => {
    const grid = setup([{ x: 0, y: 0, cols: 2, rows: 1 }]);
    const item = grid.grid[0];
    press(item.el, ' ');
    press(item.el, 'ArrowLeft');
    press(item.el, 'ArrowUp');
    expect(item.$item()).toMatchObject({ x: 0, y: 0 });
    for (let i = 0; i < 5; i++) {
      press(item.el, 'ArrowRight');
    }
    expect(item.$item()).toMatchObject({ x: 2, y: 0 });
    // the element is shown in the cell, not past the grid
    expect(item.el.style.transform || item.el.style.left).toContain('200px');
    press(item.el, 'ArrowLeft');
    expect(item.$item().x).toBe(1);
    press(item.el, ' ');
  });

  it('moves to the right on the screen with the right arrow in a right-to-left grid', () => {
    const grid = setup([{ x: 2, y: 0, cols: 1, rows: 1 }], { dirType: DirTypes.RTL });
    const item = grid.grid[0];
    press(item.el, ' ');
    press(item.el, 'ArrowRight');
    expect(item.$item().x).toBe(1);
    press(item.el, 'ArrowLeft');
    press(item.el, 'ArrowLeft');
    expect(item.$item().x).toBe(3);
    press(item.el, ' ');
  });

  it('drops the item when it loses focus', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    const item = grid.grid[0];
    press(item.el, ' ');
    press(item.el, 'ArrowDown');
    item.el.dispatchEvent(new FocusEvent('focusout'));
    expect(grid.dragInProgress).toBe(false);
    expect(item.item()).toMatchObject({ x: 0, y: 1 });
  });

  it('leaves the keys pressed in the content of the item and with a modifier to the app', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    const item = grid.grid[0];
    const button = item.el.querySelector('button')!;
    expect(press(button, ' ').defaultPrevented).toBe(false);
    expect(press(item.el, 'Enter', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(grid.dragInProgress).toBe(false);
    press(item.el, 'Enter');
    expect(press(item.el, 'Tab').defaultPrevented).toBe(false);
    expect(press(button, 'ArrowDown').defaultPrevented).toBe(false);
    expect(item.$item().y).toBe(0);
    press(item.el, 'Enter');
  });

  it('does not grab an item while another one is dragged', () => {
    const grid = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    press(grid.grid[0].el, ' ');
    press(grid.grid[1].el, ' ');
    expect(grid.grid[1].el.classList).not.toContain('gridster-item-moving');
    press(grid.grid[1].el, 'ArrowDown');
    expect(grid.grid[1].$item().y).toBe(0);
    press(grid.grid[0].el, ' ');
  });

  it('reads the text of the app, and puts the item back when the stop callback refuses the drop', async () => {
    const keyboardAnnouncement = (action: string, item: GridsterItemConfig, place: { x: number; y: number }) =>
      `${item['title']} ${action} ${place.x} ${place.y}`;
    const stop = vi.fn(() => Promise.reject(new Error('no')));
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1, title: 'Sales' }], { draggable: { keyboardAnnouncement, stop } });
    const item = grid.grid[0];
    press(item.el, ' ');
    expect(announcer()).toBe('Sales grab 0 0');
    press(item.el, 'ArrowDown');
    expect(announcer()).toBe('Sales move 0 1');
    press(item.el, ' ');
    expect(stop).toHaveBeenCalledOnce();
    await Promise.resolve();
    await Promise.resolve();
    expect(item.$item()).toMatchObject({ x: 0, y: 0 });
    expect(item.item()).toMatchObject({ x: 0, y: 0 });
    expect(announcer()).toBe('Sales cancel 0 0');
  });

  it('does not grab the item again before the stop callback has kept or undone the drop', async () => {
    let resolve!: () => void;
    const stop = vi.fn(() => new Promise<void>(r => (resolve = r)));
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { draggable: { stop } }
    );
    const item = grid.grid[0];
    press(item.el, ' ');
    press(item.el, 'ArrowDown');
    press(item.el, 'Enter');
    expect(press(item.el, ' ').defaultPrevented).toBe(false);
    expect(grid.dragInProgress).toBe(false);
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(item.item()).toMatchObject({ x: 0, y: 1 });
    press(item.el, ' ');
    expect(grid.dragInProgress).toBe(true);
    press(item.el, 'ArrowRight');
    expect(item.$item()).toMatchObject({ x: 1, y: 1 });
    press(item.el, 'Escape');
  });

  it('starts no other drag, with the pointer or the keyboard, before the stop callback has decided', async () => {
    let resolve!: () => void;
    const stop = vi.fn(() => new Promise<void>(r => (resolve = r)));
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { draggable: { stop }, resizable: { enabled: true } }
    );
    const [first, second] = grid.grid;
    press(first.el, ' ');
    press(first.el, 'ArrowDown');
    press(first.el, 'Enter');
    press(second.el, ' ');
    first.el.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 110, bubbles: true }));
    first.el.querySelector<HTMLElement>('.handle-se')?.dispatchEvent(new MouseEvent('mousedown', { clientX: 99, clientY: 199, bubbles: true }));
    expect(grid.dragInProgress).toBe(false);
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(grid.dropPending).toBe(false);
    expect(first.item()).toMatchObject({ x: 0, y: 1 });
    press(second.el, ' ');
    expect(grid.dragInProgress).toBe(true);
    press(second.el, 'Escape');
  });

  it('puts the item back and takes drags again when the stop callback throws', () => {
    const stop = vi.fn(() => {
      throw new Error('no');
    });
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { draggable: { stop } }
    );
    const [moved, other] = grid.grid;
    press(moved.el, ' ');
    press(moved.el, 'ArrowRight');
    // a listener's error goes to the error handler of the app: call the handler itself
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    Object.defineProperty(enter, 'target', { value: moved.el });
    expect(() => moved.drag.onKeydown(enter)).toThrow('no');
    expect(grid.dropPending).toBe(false);
    expect(moved.$item()).toMatchObject({ x: 0, y: 0 });
    expect(other.$item()).toMatchObject({ x: 1, y: 0 });
    press(moved.el, ' ');
    expect(grid.dragInProgress).toBe(true);
    press(moved.el, 'Escape');
  });

  it('moves past an item it cannot push to the free cell after it', () => {
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { pushItems: false, swap: false }
    );
    const [moved, other] = grid.grid;
    press(moved.el, ' ');
    press(moved.el, 'ArrowRight');
    expect(moved.$item().x).toBe(0);
    press(moved.el, 'ArrowRight');
    expect(moved.$item().x).toBe(2);
    press(moved.el, ' ');
    expect(moved.item()).toMatchObject({ x: 2, y: 0 });
    expect(other.item()).toMatchObject({ x: 1, y: 0 });
  });

  it('moves only as far as a pointer reaches: inside a grid that does not scroll, a cell past one that does', () => {
    // a fixed grid that does not scroll is as large as its items, here 4 by 4
    const fit = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], {
      maxCols: 100,
      maxRows: 100,
      disableScrollHorizontal: true,
      disableScrollVertical: true
    });
    let item = fit.grid[0];
    press(item.el, ' ');
    for (let i = 0; i < 10; i++) {
      press(item.el, 'ArrowRight');
      press(item.el, 'ArrowDown');
    }
    expect(item.$item()).toMatchObject({ x: 3, y: 3 });
    press(item.el, 'Escape');

    // one that scrolls vertically grows down to maxRows
    const scrolling = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { maxCols: 100, maxRows: 6, disableScrollHorizontal: true });
    item = scrolling.grid[0];
    press(item.el, ' ');
    for (let i = 0; i < 10; i++) {
      press(item.el, 'ArrowRight');
      press(item.el, 'ArrowDown');
    }
    expect(item.$item()).toMatchObject({ x: 3, y: 5 });
    press(item.el, 'Escape');
  });

  it('keeps the item in the visible grid with the boundary control', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { maxRows: 100, enableBoundaryControl: true, disableScrollVertical: true });
    const item = grid.grid[0];
    Object.defineProperty(grid.el, 'clientHeight', { value: 250, configurable: true });
    press(item.el, ' ');
    for (let i = 0; i < 5; i++) {
      press(item.el, 'ArrowDown');
    }
    expect(item.$item().y).toBe(1);
    press(item.el, 'Escape');
  });

  it('reaches every cell with the boundary control when cells are not a whole number of pixels wide', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], {
      fixedColWidth: 100.6,
      fixedRowHeight: 100.6,
      enableBoundaryControl: true,
      disableScrollHorizontal: true,
      disableScrollVertical: true
    });
    for (const key of ['clientWidth', 'clientHeight']) {
      Object.defineProperty(grid.el, key, { value: 1000, configurable: true });
    }
    const item = grid.grid[0];
    press(item.el, ' ');
    for (let i = 0; i < 3; i++) {
      press(item.el, 'ArrowRight');
      press(item.el, 'ArrowDown');
      expect(item.$item()).toMatchObject({ x: i + 1, y: i + 1 });
    }
    press(item.el, 'Escape');
  });

  it('starts no drag while a resize waits for its stop callback', async () => {
    let resolve!: () => void;
    const stop = vi.fn(() => new Promise<void>(r => (resolve = r)));
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 2, y: 0, cols: 1, rows: 1 }
      ],
      { resizable: { enabled: true, stop } }
    );
    const [resized, other] = grid.grid;
    resized.el.querySelector('.handle-se')!.dispatchEvent(new MouseEvent('mousedown', { clientX: 99, clientY: 99, bubbles: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 199, clientY: 99 }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: 199, clientY: 99 }));
    expect(grid.dropPending).toBe(true);
    press(other.el, ' ');
    expect(grid.dragInProgress).toBe(false);
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(grid.dropPending).toBe(false);
    press(other.el, ' ');
    expect(grid.dragInProgress).toBe(true);
    press(other.el, 'Escape');
  });

  it('moves an item below another one in a grid that compacts up', () => {
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 0, y: 1, cols: 1, rows: 1 }
      ],
      { compactType: CompactType.CompactUp }
    );
    const [moved, other] = grid.grid;
    press(moved.el, ' ');
    press(moved.el, 'ArrowDown');
    press(moved.el, 'ArrowDown');
    press(moved.el, ' ');
    expect(moved.item().y).toBeGreaterThan(other.item().y);
  });

  it('puts everything back when the grabbed item loses focus as it is taken out of the page', () => {
    const changed = vi.fn();
    const grid = setup(
      [
        { x: 0, y: 0, cols: 1, rows: 1 },
        { x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { itemChangeCallback: changed }
    );
    const [moved, other] = grid.grid;
    press(moved.el, ' ');
    press(moved.el, 'ArrowRight');
    const parent = moved.el.parentNode!;
    const next = moved.el.nextSibling;
    moved.el.remove();
    moved.el.dispatchEvent(new FocusEvent('focusout'));
    parent.insertBefore(moved.el, next);
    expect(grid.dragInProgress).toBe(false);
    expect(other.$item()).toMatchObject({ x: 1, y: 0 });
    expect(changed).not.toHaveBeenCalled();
  });

  it('puts the item back when the keyboard drag is turned off during it', () => {
    const grid = setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    const item = grid.grid[0];
    press(item.el, ' ');
    press(item.el, 'ArrowDown');
    turnKeyboardOff();
    expect(grid.dragInProgress).toBe(false);
    expect(item.$item()).toMatchObject({ x: 0, y: 0 });
    expect(item.el.hasAttribute('tabindex')).toBe(false);
  });

  it('releases the grid when the item is removed during a keyboard drag', () => {
    const grid = setup([
      { x: 0, y: 0, cols: 1, rows: 1 },
      { x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    press(grid.grid[0].el, ' ');
    press(grid.grid[0].el, 'ArrowRight');
    fixture.componentInstance.items = [fixture.componentInstance.items[1]];
    fixture.detectChanges();
    expect(grid.dragInProgress).toBe(false);
    expect(grid.movingItem).toBeNull();
    expect(grid.grid[0].$item()).toMatchObject({ x: 1, y: 0 });
  });
});
