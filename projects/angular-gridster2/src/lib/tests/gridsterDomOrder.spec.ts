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
    <span class="before"></span>
    @for (item of items(); track item['id']) {
      <gridster-item [item]="item" [attr.data-id]="item['id']" />
    }
  </gridster>`
})
class OrderGrid {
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
    orderItemsInDom: true,
    draggable: { enabled: true, keyboard: true }
  });
  items = signal<GridsterItemConfig[]>([]);
}

let fixture: ComponentFixture<OrderGrid>;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): Gridster {
  fixture = TestBed.createComponent(OrderGrid);
  fixture.componentInstance.items.set(items);
  fixture.componentInstance.options.update(own => ({ ...own, ...options }));
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  return grid;
}

const order = (): string[] => Array.from(fixture.nativeElement.querySelectorAll('gridster-item')).map(el => (el as Element).getAttribute('data-id')!);

describe('the order of the items in the DOM', () => {
  it('follows the grid, row by row, and leaves the other nodes where they are', () => {
    setup([
      { id: 'd', x: 1, y: 1, cols: 1, rows: 1 },
      { id: 'b', x: 2, y: 0, cols: 1, rows: 1 },
      { id: 'c', x: 0, y: 1, cols: 1, rows: 1 },
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
    ]);
    expect(order()).toEqual(['a', 'b', 'c', 'd']);
    const gridster = fixture.nativeElement.querySelector('gridster');
    expect(gridster.querySelector('.before').nextElementSibling.getAttribute('data-id')).toBe('a');
  });

  it('follows the app reordering its list, with no place changed', async () => {
    setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    fixture.componentInstance.items.update(list => [list[1], list[0]]);
    fixture.detectChanges();
    await Promise.resolve();
    expect(order()).toEqual(['a', 'b']);
  });

  it('waits for the decision of an async drop', async () => {
    const grid = setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    grid.dropPending = true;
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1]]);
    fixture.detectChanges();
    grid.api.calculateLayout();
    await Promise.resolve();
    expect(order()).toEqual(['a', 'b']);
    // the decision runs no layout when the item stays
    grid.dropPending = false;
    await Promise.resolve();
    expect(order()).toEqual(['b', 'a']);
  });

  it('orders a grid out of the document, where moveBefore throws', () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto['moveBefore'] = function (this: Element, node: Node, child: Node | null) {
      if (!this.isConnected) {
        throw new DOMException('not connected', 'HierarchyRequestError');
      }
      this.insertBefore(node, child);
    };
    try {
      const grid = setup([
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
      ]);
      fixture.nativeElement.remove();
      fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1]]);
      expect(() => {
        fixture.detectChanges();
        grid.api.calculateLayout();
      }).not.toThrow();
      expect(order()).toEqual(['b', 'a']);
    } finally {
      delete proto['moveBefore'];
    }
  });

  it('stays as Angular renders it in server rendering', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    setup([
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
    ]);
    expect(order()).toEqual(['b', 'a']);
  });

  it('stays as Angular renders it when the option is off', () => {
    setup(
      [
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
      ],
      { orderItemsInDom: false }
    );
    expect(order()).toEqual(['b', 'a']);
  });

  it('follows the items as they are added, removed and moved, with Angular still in step', async () => {
    const grid = setup([
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
    ]);
    expect(order()).toEqual(['a', 'b']);
    const items = fixture.componentInstance.items;
    items.update(list => [{ id: 'c', x: 3, y: 3, cols: 1, rows: 1 }, ...list, { id: 'first', x: 3, y: 0, cols: 1, rows: 1 }]);
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(order()).toEqual(['a', 'b', 'first', 'c']);
    items.update(list => list.filter(item => item['id'] !== 'b').reverse());
    fixture.detectChanges();
    grid.api.calculateLayout();
    expect(order()).toEqual(['a', 'first', 'c']);
    expect(fixture.nativeElement.querySelectorAll('gridster-item').length).toBe(3);
    expect(grid.grid.length).toBe(3);
  });

  it('follows a drop, and keeps the focus on the dropped item', async () => {
    const grid = setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    const a = grid.grid.find(item => item.item()['id'] === 'a')!;
    a.el.focus();
    const key = (k: string) => a.el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key(' ');
    key('ArrowDown');
    key('ArrowRight');
    key('ArrowRight');
    // a layout during the drag leaves the order, and the focus, alone
    grid.api.calculateLayout();
    expect(order()).toEqual(['a', 'b']);
    expect(grid.dragInProgress).toBe(true);
    key('Enter');
    await new Promise(resolve => setTimeout(resolve));
    expect(order()).toEqual(['b', 'a']);
    expect(document.activeElement).toBe(a.el);
  });

  it('moves only the elements out of place, and gets every order right', () => {
    const moved: Node[] = [];
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto['moveBefore'] = function (this: Element, node: Node, child: Node | null) {
      moved.push(node);
      this.insertBefore(node, child);
    };
    try {
      setup([
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
        { id: 'c', x: 2, y: 0, cols: 1, rows: 1 },
        { id: 'd', x: 3, y: 0, cols: 1, rows: 1 },
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
      ]);
      expect(order()).toEqual(['a', 'b', 'c', 'd']);
      expect(moved.map(node => (node as Element).getAttribute('data-id'))).toEqual(['a']);

      // every order of five items in a row
      const ids = ['a', 'b', 'c', 'd', 'e'];
      for (let n = 0; n < 120; n++) {
        const left = [...ids];
        let rest = n;
        const permutation: string[] = [];
        for (let k = left.length; k > 0; k--) {
          permutation.push(left.splice(rest % k, 1)[0]);
          rest = Math.floor(rest / k);
        }
        setup(permutation.map(id => ({ id, x: ids.indexOf(id) % 4, y: Math.floor(ids.indexOf(id) / 4), cols: 1, rows: 1 })));
        expect(order()).toEqual(ids);
        expect(fixture.nativeElement.querySelector('gridster .before').nextElementSibling.getAttribute('data-id')).toBe('a');
        fixture.destroy();
      }
    } finally {
      delete proto['moveBefore'];
    }
  });

  it('follows an item the app moves through its own config', async () => {
    setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1]]);
    fixture.detectChanges();
    await Promise.resolve();
    expect(order()).toEqual(['b', 'a']);
  });

  it('orders once for all the items the app moves at the same time', async () => {
    let moves = 0;
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto['moveBefore'] = function (this: Element, node: Node, child: Node | null) {
      moves++;
      this.insertBefore(node, child);
    };
    try {
      setup([
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
        { id: 'c', x: 2, y: 0, cols: 1, rows: 1 }
      ]);
      moves = 0;
      // a goes last, b and c each one to the left: one move is enough
      fixture.componentInstance.items.update(list => [
        { ...list[0], x: 2 },
        { ...list[1], x: 0 },
        { ...list[2], x: 1 }
      ]);
      fixture.detectChanges();
      await Promise.resolve();
      expect(order()).toEqual(['b', 'c', 'a']);
      expect(moves).toBe(1);
    } finally {
      delete proto['moveBefore'];
    }
  });

  it('orders after a drag that ends with no layout', async () => {
    const grid = setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    grid.dragInProgress = true;
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1]]);
    fixture.detectChanges();
    await Promise.resolve();
    expect(order()).toEqual(['a', 'b']);
    grid.dragInProgress = false;
    await Promise.resolve();
    expect(order()).toEqual(['b', 'a']);
  });

  it('waits while the focus is in the content of an item that would move, where the browser has no moveBefore', async () => {
    const grid = setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
      { id: 'c', x: 2, y: 0, cols: 1, rows: 1 }
    ]);
    const a = grid.grid.find(item => item.item()['id'] === 'a')!;
    const input = document.createElement('input');
    a.el.appendChild(input);
    input.focus();
    const blurred = vi.fn();
    input.addEventListener('blur', blurred);
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1], list[2]]);
    fixture.detectChanges();
    // also through the layout after the change
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(order()).toEqual(['a', 'b', 'c']);
    expect(blurred).not.toHaveBeenCalled();
    // the order follows the end of the edit, with no layout
    input.blur();
    await new Promise(resolve => setTimeout(resolve));
    await Promise.resolve();
    expect(order()).toEqual(['b', 'c', 'a']);
  });

  it('waits for the next edit after an item is taken away while it is edited', async () => {
    const grid = setup([
      { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
      { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
      { id: 'c', x: 2, y: 0, cols: 1, rows: 1 }
    ]);
    const edit = (id: string): HTMLInputElement => {
      const input = document.createElement('input');
      grid.grid.find(item => item.item()['id'] === id)!.el.appendChild(input);
      input.focus();
      return input;
    };
    edit('a');
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1], list[2]]);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 50));
    // a goes away with the focus, with no focusout
    fixture.componentInstance.items.update(list => [list[1], list[2]]);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 50));
    const input = edit('b');
    fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1]]);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(order()).toEqual(['b', 'c']);
    input.blur();
    await new Promise(resolve => setTimeout(resolve));
    await Promise.resolve();
    expect(order()).toEqual(['c', 'b']);
  });

  it('gives the focus back to an svg in a moved item', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    // a moveBefore that loses the focus, as insertBefore does
    proto['moveBefore'] = function (this: Element, node: Node, child: Node | null) {
      this.insertBefore(node, child);
    };
    try {
      const grid = setup([
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 },
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
        { id: 'c', x: 2, y: 0, cols: 1, rows: 1 }
      ]);
      const a = grid.grid.find(item => item.item()['id'] === 'a')!;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('tabindex', '0');
      a.el.appendChild(svg);
      svg.focus();
      expect(document.activeElement).toBe(svg);
      fixture.componentInstance.items.update(list => [{ ...list[0], x: 3, y: 3 }, list[1], list[2]]);
      fixture.detectChanges();
      await Promise.resolve();
      expect(order()).toEqual(['b', 'c', 'a']);
      expect(document.activeElement).toBe(svg);
    } finally {
      delete proto['moveBefore'];
    }
  });

  it('moves the elements with moveBefore where the browser has it', () => {
    const moved: Node[] = [];
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto['moveBefore'] = function (this: Element, node: Node, child: Node | null) {
      moved.push(node);
      this.insertBefore(node, child);
    };
    try {
      setup([
        { id: 'b', x: 1, y: 0, cols: 1, rows: 1 },
        { id: 'a', x: 0, y: 0, cols: 1, rows: 1 }
      ]);
    } finally {
      delete proto['moveBefore'];
    }
    expect(order()).toEqual(['a', 'b']);
    expect(moved.length).toBeGreaterThan(0);
  });
});
