import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `@if (shown()) {
    <gridster [options]="options()">
      @for (item of items(); track item.id) {
        <gridster-item [item]="item"><button class="inside">in</button></gridster-item>
      }
    </gridster>
  }`
})
class SelectGrid {
  shown = signal(true);
  changes: number[][] = [];
  options = signal<GridsterConfig>({
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 3,
    maxCols: 3,
    minRows: 3,
    maxRows: 3,
    draggable: { enabled: true },
    selectable: { enabled: true, change: selected => this.changes.push(selected.map(item => item.id)) }
  });
  items = signal<GridsterItemConfig[]>([]);
}

let fixture: ComponentFixture<SelectGrid>;
let grid: Gridster;
let host: SelectGrid;

// row by row: 1 2 3 / 4 5 6, given out of order
const six = (): GridsterItemConfig[] => [
  { id: 5, x: 1, y: 1, cols: 1, rows: 1 },
  { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
  { id: 2, x: 1, y: 0, cols: 1, rows: 1 },
  { id: 3, x: 2, y: 0, cols: 1, rows: 1 },
  { id: 4, x: 0, y: 1, cols: 1, rows: 1 },
  { id: 6, x: 2, y: 1, cols: 1, rows: 1 }
];

function setup(items: GridsterItemConfig[] = six(), selectable: GridsterConfig['selectable'] = {}): void {
  fixture = TestBed.createComponent(SelectGrid);
  host = fixture.componentInstance;
  host.items.set(items);
  host.options.update(own => ({ ...own, selectable: { ...own.selectable, ...selectable } }));
  fixture.detectChanges();
  grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
}

const el = (id: number): HTMLElement => grid.grid.find(item => item.item().id === id)!.el;

function pointer(type: string, target: Element, init: PointerEventInit = {}): void {
  const Pointer = typeof PointerEvent === 'function' ? PointerEvent : (MouseEvent as typeof PointerEvent);
  target.dispatchEvent(new Pointer(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true, ...init }));
  fixture.detectChanges();
}

const press = (id: number, init: PointerEventInit = {}): void => pointer('pointerdown', el(id), init);
const selected = (): number[] => grid.api.getSelectedItems().map(item => item.id);
const marked = (): number[] =>
  grid.grid
    .filter(item => item.el.classList.contains('gridster-item-selected'))
    .map(item => item.item().id)
    .sort();

describe('the selection of items', () => {
  it('selects the pressed item, marks it with a class and tells the app', () => {
    setup();
    press(2);
    expect(selected()).toEqual([2]);
    expect(marked()).toEqual([2]);
    press(4);
    expect(selected()).toEqual([4]);
    expect(marked()).toEqual([4]);
    // the same item again is no change
    press(4);
    expect(host.changes).toEqual([[2], [4]]);
  });

  it('selects from a press in the content of an item, and not with another button', () => {
    setup();
    pointer('pointerdown', el(3).querySelector('.inside')!);
    expect(selected()).toEqual([3]);
    press(1, { button: 2 });
    expect(selected()).toEqual([3]);
  });

  it('adds an item or takes it out with Ctrl or Cmd', () => {
    setup();
    press(1);
    press(3, { ctrlKey: true });
    press(5, { metaKey: true });
    expect(selected()).toEqual([1, 3, 5]);
    press(3, { ctrlKey: true });
    expect(selected()).toEqual([1, 5]);
    expect(marked()).toEqual([1, 5]);
  });

  it('selects up to the item with Shift, in the order of the grid, from the last item pressed without it', () => {
    setup();
    press(2);
    press(5, { shiftKey: true });
    expect(selected()).toEqual([2, 3, 4, 5]);
    // from the same item, the other way: the pressed one is the last
    press(1, { shiftKey: true });
    expect(selected()).toEqual([2, 1]);
    // with no item to start from it selects the item
    setup();
    press(4, { shiftKey: true });
    expect(selected()).toEqual([4]);
  });

  it('selects one item at a time with multiple false', () => {
    setup(six(), { multiple: false });
    press(1);
    press(3, { ctrlKey: true });
    expect(selected()).toEqual([3]);
    press(5, { shiftKey: true });
    expect(selected()).toEqual([5]);
    press(5, { ctrlKey: true });
    expect(selected()).toEqual([]);
    grid.api.setSelectedItems(host.items().slice(0, 3));
    expect(selected()).toEqual([2]);
  });

  it('selects none with a press on the grid itself, and keeps the selection with a modifier', () => {
    setup();
    press(1);
    pointer('pointerdown', grid.el, { ctrlKey: true });
    expect(selected()).toEqual([1]);
    pointer('pointerdown', grid.el);
    expect(selected()).toEqual([]);
    expect(marked()).toEqual([]);
  });

  it('selects with a tap, and not with a touch that moves or is cancelled', () => {
    setup();
    pointer('pointerdown', el(1), { pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(selected()).toEqual([]);
    pointer('pointerup', el(1), { pointerType: 'touch', clientX: 12, clientY: 11 });
    expect(selected()).toEqual([1]);
    pointer('pointerdown', el(2), { pointerType: 'touch', clientX: 10, clientY: 10 });
    pointer('pointerup', el(2), { pointerType: 'touch', clientX: 10, clientY: 60 });
    pointer('pointerdown', el(3), { pointerType: 'touch', clientX: 10, clientY: 10 });
    pointer('pointercancel', el(3), { pointerType: 'touch' });
    pointer('pointerup', el(3), { pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(selected()).toEqual([1]);
  });

  it('gets and sets the selection from the api', () => {
    setup();
    const [five, one] = host.items();
    grid.api.setSelectedItems([one, five, one, { id: 9, x: 0, y: 0, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    expect(selected()).toEqual([1, 5]);
    expect(marked()).toEqual([1, 5]);
    expect(host.changes).toEqual([[1, 5]]);
    // Shift goes on from the last one set
    press(6, { shiftKey: true });
    expect(selected()).toEqual([5, 6]);
    grid.api.setSelectedItems([]);
    expect(selected()).toEqual([]);
  });

  it('takes an item that leaves the grid out of the selection', () => {
    setup();
    press(1);
    press(2, { ctrlKey: true });
    host.items.update(items => items.filter(item => item.id !== 1));
    fixture.detectChanges();
    expect(selected()).toEqual([2]);
    expect(host.changes.at(-1)).toEqual([2]);
  });

  it('selects nothing when it is off, and lets go of the selection when it is turned off', () => {
    setup(six(), { enabled: false });
    press(1);
    expect(selected()).toEqual([]);
    setup();
    press(1);
    host.options.update(own => ({ ...own, selectable: { ...own.selectable, enabled: false } }));
    fixture.detectChanges();
    expect(selected()).toEqual([]);
    expect(marked()).toEqual([]);
    expect(host.changes).toEqual([[1], []]);
    press(2);
    expect(selected()).toEqual([]);
  });

  it('does not tell the app of a selection that goes with its grid', () => {
    setup();
    press(1);
    press(2, { ctrlKey: true });
    host.changes = [];
    host.shown.set(false);
    fixture.detectChanges();
    expect(host.changes).toEqual([]);
  });

  describe('with the keyboard', () => {
    const key = (id: number, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
      el(id).dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };

    it('lets the items take the focus while they can be selected', () => {
      setup(six(), { enabled: false });
      expect(el(1).hasAttribute('tabindex')).toBe(false);
      setup();
      expect(el(1).getAttribute('tabindex')).toBe('0');
      host.options.update(own => ({ ...own, selectable: { ...own.selectable, enabled: false } }));
      fixture.detectChanges();
      grid.api.calculateLayout();
      expect(el(1).hasAttribute('tabindex')).toBe(false);
    });

    it('selects the focused item with Space or Enter, and keeps the page from scrolling', () => {
      setup();
      expect(key(2, ' ').defaultPrevented).toBe(true);
      expect(selected()).toEqual([2]);
      key(4, 'Enter');
      expect(selected()).toEqual([4]);
      expect(marked()).toEqual([4]);
      // a held key does not select again and again
      key(5, ' ', { repeat: true });
      expect(selected()).toEqual([4]);
    });

    it('adds or takes out with Ctrl or Cmd, and selects up to the item with Shift', () => {
      setup();
      key(1, ' ');
      key(3, ' ', { ctrlKey: true });
      key(5, 'Enter', { metaKey: true });
      expect(selected()).toEqual([1, 3, 5]);
      key(3, ' ', { ctrlKey: true });
      expect(selected()).toEqual([1, 5]);
      key(2, ' ');
      key(4, ' ', { shiftKey: true });
      expect(selected()).toEqual([2, 3, 4]);
    });

    it('selects none with Escape, and all in the order of the grid with Ctrl or Cmd and A', () => {
      setup();
      key(2, ' ');
      key(2, 'Escape');
      expect(selected()).toEqual([]);
      expect(key(5, 'a', { ctrlKey: true }).defaultPrevented).toBe(true);
      expect(selected()).toEqual([1, 2, 3, 4, 5, 6]);
      setup(six(), { multiple: false });
      key(5, 'a', { metaKey: true });
      expect(selected()).toEqual([]);
    });

    it('leaves the keys pressed in the content of an item to it', () => {
      setup();
      const inside = el(1).querySelector('.inside')!;
      const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      inside.dispatchEvent(event);
      expect(selected()).toEqual([]);
      expect(event.defaultPrevented).toBe(false);
    });

    it('selects the item the keyboard grabs, and leaves the keys of the drag to it', () => {
      setup();
      host.options.update(own => ({ ...own, draggable: { enabled: true, keyboard: true } }));
      fixture.detectChanges();
      grid.api.calculateLayout();
      // grabbed and selected, and put back
      key(1, ' ');
      expect(grid.dragInProgress).toBe(true);
      key(1, 'Escape');
      key(2, ' ', { ctrlKey: true });
      expect(selected()).toEqual([1, 2]);
      // grabbed: selected alone
      key(6, ' ');
      expect(selected()).toEqual([6]);
      expect(grid.dragInProgress).toBe(true);
      // Escape puts the item back, and the selection stays; Space drops, and does not select again
      key(6, 'Escape');
      expect(grid.dragInProgress).toBe(false);
      expect(selected()).toEqual([6]);
      key(5, ' ', { ctrlKey: true });
      expect(grid.dragInProgress).toBe(false);
      expect(selected()).toEqual([6, 5]);
    });

    it('selects the item alone with Shift where Shift resizes it with the keyboard', () => {
      setup();
      host.options.update(own => ({ ...own, resizable: { enabled: true, keyboard: true } }));
      fixture.detectChanges();
      grid.api.calculateLayout();
      key(1, ' ');
      key(6, ' ', { shiftKey: true });
      expect(selected()).toEqual([6]);
      expect(grid.dragInProgress).toBe(true);
      key(6, 'Escape');
      expect(selected()).toEqual([6]);
    });
  });

  it('leaves a press in a grid inside an item to that grid', () => {
    setup();
    const inner = document.createElement('gridster');
    const innerItem = document.createElement('gridster-item');
    inner.appendChild(innerItem);
    el(1).appendChild(inner);
    press(2);
    pointer('pointerdown', innerItem);
    pointer('pointerdown', inner);
    expect(selected()).toEqual([2]);
  });
});
