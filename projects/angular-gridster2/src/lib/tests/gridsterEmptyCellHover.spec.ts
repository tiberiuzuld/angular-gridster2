import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()">
    <button gridsterEmptyCellHover class="add">+</button>
    @for (item of items(); track $index) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class HoverGrid {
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
    useTransformPositioning: false,
    enableEmptyCellHover: true,
    draggable: { enabled: true, keyboard: true }
  });
  items = signal<GridsterItemConfig[]>([]);
}

let fixture: ComponentFixture<HoverGrid>;
let grid: Gridster;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): Gridster {
  fixture = TestBed.createComponent(HoverGrid);
  fixture.componentInstance.items.set(items);
  fixture.componentInstance.options.update(own => ({ ...own, ...options }));
  fixture.detectChanges();
  grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
  grid.api.calculateLayout();
  return grid;
}

function pointer(type: string, clientX: number, clientY: number, init: { pointerType?: string; buttons?: number } = {}): void {
  const event = new MouseEvent(type, { clientX, clientY, buttons: init.buttons ?? 0, bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' });
  grid.el.dispatchEvent(event);
}

function hover(): HTMLElement {
  return fixture.nativeElement.querySelector('.gridster-empty-cell-hover');
}

const shown = (): boolean => hover().style.display === 'block';

describe('the hover on empty cells', () => {
  it('shows the free cell under the mouse, and not over an item or after the mouse leaves', () => {
    setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    expect(shown()).toBe(false);
    pointer('pointermove', 150, 250);
    expect(shown()).toBe(true);
    expect(hover().style.left).toBe('100px');
    expect(hover().style.top).toBe('200px');
    expect(hover().style.width).toBe('100px');
    expect(hover().style.height).toBe('100px');
    pointer('pointermove', 50, 50);
    expect(shown()).toBe(false);
    pointer('pointermove', 350, 50);
    expect(hover().style.left).toBe('300px');
    pointer('pointerleave', 350, 50);
    expect(shown()).toBe(false);
  });

  it('is off by default', () => {
    setup([], { enableEmptyCellHover: false });
    pointer('pointermove', 150, 250);
    expect(shown()).toBe(false);
  });

  it('takes the size of a new item, moved back inside the grid', () => {
    setup([], { defaultItemCols: 2, defaultItemRows: 2 });
    pointer('pointermove', 350, 350);
    expect(shown()).toBe(true);
    expect([hover().style.left, hover().style.top, hover().style.width, hover().style.height]).toEqual(['200px', '200px', '200px', '200px']);
  });

  it('is only for a mouse with no button pressed', () => {
    setup([]);
    pointer('pointermove', 150, 150, { pointerType: 'touch' });
    expect(shown()).toBe(false);
    pointer('pointermove', 150, 150, { pointerType: 'pen' });
    expect(shown()).toBe(false);
    pointer('pointermove', 150, 150, { buttons: 1 });
    expect(shown()).toBe(false);
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(true);
    pointer('pointerdown', 150, 150, { buttons: 1 });
    expect(shown()).toBe(false);
  });

  it('hides while an item is dragged, and comes back with the next move', async () => {
    setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    pointer('pointermove', 250, 250);
    expect(shown()).toBe(true);
    const item = grid.grid[0];
    item.el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(grid.dragInProgress).toBe(true);
    expect(shown()).toBe(false);
    item.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    // the grid lets go of the moved item after the events of the drop
    await new Promise(resolve => setTimeout(resolve));
    pointer('pointermove', 251, 250);
    expect(shown()).toBe(true);
  });

  it('follows the layout and the scroll under a mouse that stays where it is', () => {
    setup([]);
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(true);
    fixture.componentInstance.items.set([{ x: 1, y: 1, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(shown()).toBe(false);

    Object.defineProperty(grid.el, 'scrollTop', { value: 100, configurable: true });
    grid.el.dispatchEvent(new Event('scroll'));
    expect(shown()).toBe(true);
    expect(hover().style.top).toBe('200px');
  });

  it('takes the new size of the cells after a layout, and follows a scroll of the page', () => {
    setup([]);
    pointer('pointermove', 150, 150);
    expect(hover().style.width).toBe('100px');
    fixture.componentInstance.options.update(options => ({ ...options, fixedColWidth: 120 }));
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(hover().style.width).toBe('120px');
    expect(hover().style.left).toBe('120px');

    // the page scrolls: the grid moves up under the mouse
    grid.el.getBoundingClientRect = () => ({ left: 0, top: -100, right: 400, bottom: 300, width: 400, height: 400 }) as DOMRect;
    document.dispatchEvent(new Event('scroll'));
    expect(hover().style.top).toBe('200px');
  });

  it('lets the content of the app in it take a press, and hides on a press elsewhere', () => {
    setup([]);
    pointer('pointermove', 150, 150);
    const button = hover().querySelector('button.add')!;
    const down = new MouseEvent('pointerdown', { clientX: 150, clientY: 150, bubbles: true });
    button.dispatchEvent(down);
    expect(shown()).toBe(true);
    pointer('pointerdown', 150, 150, { buttons: 1 });
    expect(shown()).toBe(false);
  });

  it('does not show past the rows and columns of the grid, during a drag with no item in it, or when a drop waits', () => {
    const g = setup([{ x: 0, y: 0, cols: 1, rows: 1 }], { defaultItemRows: 2, minRows: 4, maxRows: 10 });
    expect(g.rows).toBe(4);
    pointer('pointermove', 150, 350);
    expect(shown()).toBe(false);
    pointer('pointermove', 150, 250);
    expect(shown()).toBe(true);
    g.dragInProgress = true;
    g.movingItem = null;
    pointer('pointermove', 151, 250);
    expect(shown()).toBe(false);
    g.dragInProgress = false;
    g.dropPending = true;
    pointer('pointermove', 152, 250);
    expect(shown()).toBe(false);
    g.dropPending = false;
    pointer('pointermove', 153, 250);
    expect(shown()).toBe(true);
  });

  it('survives a layout asked for after the grid is gone', () => {
    const g = setup([]);
    fixture.destroy();
    expect(() => g.api.calculateLayout()).not.toThrow();
  });

  it('comes back after a drag from outside the page leaves the grid, or drops on it', () => {
    const drop = vi.fn();
    setup([], { enableEmptyCellDrop: true, emptyCellDropCallback: drop });
    const drag = (type: string, init: MouseEventInit = {}) =>
      grid.el.dispatchEvent(new MouseEvent(type, { clientX: 150, clientY: 150, bubbles: true, cancelable: true, ...init }));
    drag('dragover');
    expect(grid.movingItem).not.toBeNull();
    // over an element inside the grid: the drag is still on it
    drag('dragleave', { relatedTarget: hover() });
    expect(grid.movingItem).not.toBeNull();
    drag('dragleave', { relatedTarget: null, clientX: 900 });
    expect(grid.movingItem).toBeNull();
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(true);

    drag('dragover');
    drag('drop');
    expect(drop).toHaveBeenCalledOnce();
    expect(grid.movingItem).toBeNull();
    pointer('pointermove', 151, 150);
    expect(shown()).toBe(true);
  });

  it('keeps the preview of a drag from outside while Safari leaves to a child with no element given', () => {
    setup([], { enableEmptyCellDrop: true, emptyCellDropCallback: vi.fn() });
    grid.el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 }) as DOMRect;
    const drag = (type: string, x: number) =>
      grid.el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 150, bubbles: true, cancelable: true, relatedTarget: null }));
    drag('dragover', 150);
    drag('dragleave', 150);
    expect(grid.movingItem).not.toBeNull();
    drag('dragleave', 450);
    expect(grid.movingItem).toBeNull();
  });

  it('lets the content in it take a press and a right click, with no empty cell drag or menu', () => {
    const menu = vi.fn();
    setup([], { enableEmptyCellDrag: true, emptyCellDragCallback: vi.fn(), enableEmptyCellContextMenu: true, emptyCellContextMenuCallback: menu });
    pointer('pointermove', 150, 150);
    const button = hover().querySelector('button.add')!;
    const down = new MouseEvent('mousedown', { clientX: 150, clientY: 150, buttons: 1, bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(grid.movingItem).toBeFalsy();
    button.dispatchEvent(new MouseEvent('contextmenu', { clientX: 150, clientY: 150, bubbles: true, cancelable: true }));
    expect(menu).not.toHaveBeenCalled();
  });

  it('hides when the app moves an item to the free cell under the mouse, with no layout', () => {
    setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    pointer('pointermove', 250, 250);
    expect(shown()).toBe(true);
    fixture.componentInstance.items.set([{ x: 2, y: 2, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    expect(shown()).toBe(false);
  });

  it('hides when the mouse goes into an item with no pointermove reaching the grid, as into an iframe', () => {
    setup([{ x: 0, y: 0, cols: 1, rows: 1 }]);
    pointer('pointermove', 150, 50);
    expect(shown()).toBe(true);
    const item = fixture.nativeElement.querySelector('gridster-item') as HTMLElement;
    const frame = document.createElement('iframe');
    item.appendChild(frame);
    frame.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    expect(shown()).toBe(false);
  });

  it('follows the scroll of a container in the shadow root the grid is put in after it is made', () => {
    setup([]);
    // the mouse goes over it before it is put in the shadow root
    pointer('pointermove', 150, 150);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const box = document.createElement('div');
    host.attachShadow({ mode: 'open' }).appendChild(box);
    box.appendChild(fixture.nativeElement);
    try {
      pointer('pointermove', 150, 150);
      expect(hover().style.top).toBe('100px');
      grid.el.getBoundingClientRect = () => ({ left: 0, top: -100, right: 400, bottom: 300, width: 400, height: 400 }) as DOMRect;
      box.dispatchEvent(new Event('scroll'));
      expect(hover().style.top).toBe('200px');
    } finally {
      host.remove();
    }
  });

  it('does not ask the itemValidateCallback of the app on each move of the mouse', () => {
    const validate = vi.fn(() => true);
    setup([], { itemValidateCallback: validate });
    validate.mockClear();
    pointer('pointermove', 150, 150);
    pointer('pointermove', 250, 150);
    expect(shown()).toBe(true);
    expect(validate).not.toHaveBeenCalled();
  });

  it('does not show under an item of another layer', () => {
    setup([{ x: 0, y: 0, cols: 2, rows: 1, layerIndex: 2 }], { allowMultiLayer: true });
    pointer('pointermove', 50, 50);
    expect(shown()).toBe(false);
    pointer('pointermove', 50, 150);
    expect(shown()).toBe(true);
    // a move in the item, at a point the layout does not give to it yet
    const event = new MouseEvent('pointermove', { clientX: 250, clientY: 250, bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: 'mouse' });
    (fixture.nativeElement.querySelector('gridster-item') as HTMLElement).dispatchEvent(event);
    expect(shown()).toBe(false);
  });

  it('clears the preview of a drag from outside that leaves the window at its edge, over a grid taller than it', () => {
    setup([], { enableEmptyCellDrop: true, emptyCellDropCallback: vi.fn() });
    Object.defineProperty(document.documentElement, 'clientHeight', { value: 300, configurable: true });
    try {
      const drag = (type: string, y: number) =>
        grid.el.dispatchEvent(new MouseEvent(type, { clientX: 150, clientY: y, bubbles: true, cancelable: true, relatedTarget: null }));
      drag('dragover', 250);
      drag('dragleave', 250);
      expect(grid.movingItem).not.toBeNull();
      drag('dragleave', 300);
      expect(grid.movingItem).toBeNull();
    } finally {
      delete (document.documentElement as unknown as Record<string, unknown>)['clientHeight'];
    }
  });

  it('listens to nothing in server rendering', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    setup([]);
    expect(grid.isBrowser).toBe(false);
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(false);
  });

  it('does not show in the mobile layout', () => {
    setup([], { mobileBreakpoint: 100000 });
    expect(grid.mobile).toBe(true);
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(false);
  });

  it('shows the content of the app marked gridsterEmptyCellHover, and stops when the option is turned off', () => {
    setup([]);
    expect(hover().querySelector('button.add')).not.toBeNull();
    pointer('pointermove', 150, 150);
    expect(shown()).toBe(true);
    fixture.componentInstance.options.update(options => ({ ...options, enableEmptyCellHover: false }));
    fixture.detectChanges();
    expect(shown()).toBe(false);
    pointer('pointermove', 250, 150);
    expect(shown()).toBe(false);
  });
});
