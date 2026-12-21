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
    @for (item of items(); track item.id) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class NeighboursGrid {
  changed: number[] = [];
  options = signal<GridsterConfig>({
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 6,
    maxCols: 6,
    minRows: 4,
    maxRows: 4,
    pushItems: false,
    swap: false,
    pushResizeItems: true,
    resizeNeighbours: true,
    resizable: { enabled: true, keyboard: true },
    itemChangeCallback: item => this.changed.push(item['id'])
  });
  items = signal<GridsterItemConfig[]>([]);
}

/** the push the tests below run with, see newPush */
let engine: GridsterConfig = {};
let fixture: ComponentFixture<NeighboursGrid>;
let host: NeighboursGrid;
let grid: Gridster;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): void {
  fixture = TestBed.createComponent(NeighboursGrid);
  host = fixture.componentInstance;
  host.items.set(items);
  host.options.update(own => ({ ...own, ...engine, ...options }));
  fixture.detectChanges();
  grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
}

const component = (id: number): GridsterItem => grid.grid.find(item => item.item()['id'] === id)!;

/** a key on an item; with Shift, Space starts a resize of its end edges */
function key(id: number, name: string, shiftKey = false): void {
  component(id).el.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
  fixture.detectChanges();
}

/** the place and size the grid shows for each item */
const sizes = (): string =>
  grid.grid
    .map(item => `${item.item()['id']}:${item.$item().x},${item.$item().y} ${item.$item().cols}x${item.$item().rows}`)
    .sort()
    .join(' | ');
const saved = (): string =>
  host
    .items()
    .map(item => `${item['id']}:${item.x},${item.y} ${item.cols}x${item.rows}`)
    .sort()
    .join(' | ');

for (const newPush of [false, true]) {
  describe((newPush ? 'newPush: ' : '') + 'resizeNeighbours (#726)', () => {
    beforeEach(() => (engine = { newPush }));
    const halves = (): GridsterItemConfig[] => [
      { id: 1, x: 0, y: 0, cols: 3, rows: 1 },
      { id: 2, x: 3, y: 0, cols: 3, rows: 1 }
    ];

    it('gives the item beside the edge the cells the resized item leaves, and saves both', () => {
      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:2,0 4x1');
      // nothing is saved before the end
      expect(saved()).toBe('1:0,0 3x1 | 2:3,0 3x1');
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 1x1 | 2:1,0 5x1');
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 1x1 | 2:1,0 5x1');
      expect(host.changed.sort()).toEqual([1, 2]);
    });

    it('gives the item its own size back as the edge moves back, and makes it smaller past that with pushResizeItems', () => {
      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      key(1, 'ArrowRight');
      expect(sizes()).toBe('1:0,0 3x1 | 2:3,0 3x1');
      key(1, 'ArrowRight');
      expect(sizes()).toBe('1:0,0 4x1 | 2:4,0 2x1');
      key(1, 'ArrowLeft');
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:2,0 4x1');
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 2x1 | 2:2,0 4x1');
    });

    it('gives all their sizes back when the resize is cancelled', () => {
      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      key(1, 'Escape');
      expect(sizes()).toBe('1:0,0 3x1 | 2:3,0 3x1');
      expect(host.changed).toEqual([]);
    });

    it('follows the bottom edge too, with the item below', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 2, rows: 2 },
        { id: 2, x: 0, y: 2, cols: 2, rows: 2 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowUp');
      expect(sizes()).toBe('1:0,0 2x1 | 2:0,1 2x3');
      key(1, 'Enter');
    });

    it('lets an item grow as far as it can: up to its largest size, and to the items in its way', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 1 },
        { id: 2, x: 3, y: 0, cols: 1, rows: 1, maxItemCols: 2 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 1x1 | 2:2,0 2x1');
      key(1, 'Enter');

      // the item beside is two rows high: the cell under the resized item, which it would cover, is taken
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 1 },
        { id: 2, x: 3, y: 0, cols: 2, rows: 2 },
        { id: 3, x: 2, y: 1, cols: 1, rows: 1 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 2x2 | 3:2,1 1x1');
      key(1, 'Enter');
    });

    /** a move of the pointer on the handle of the right edge of item 1, to a column of the grid */
    const edgeTo = (column: number): void => {
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: column * 100 - 2, clientY: 50 }));
      fixture.detectChanges();
    };
    const pressEdge = (): void => {
      const handle = component(1).el.querySelector('.handle-e') as HTMLElement;
      handle.dispatchEvent(new MouseEvent('mousedown', { clientX: 298, clientY: 50, bubbles: true }));
    };

    it('gives the cells to the item beside it after one move from past the start of the edge to inside it', () => {
      setup(halves());
      pressEdge();
      edgeTo(5);
      expect(sizes()).toBe('1:0,0 5x1 | 2:5,0 1x1');
      edgeTo(2);
      expect(sizes()).toBe('1:0,0 2x1 | 2:2,0 4x1');
      document.dispatchEvent(new MouseEvent('mouseup'));
      expect(saved()).toBe('1:0,0 2x1 | 2:2,0 4x1');
    });

    it('keeps the item beside an edge off the resized item when the size asked for is not allowed', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 2, rows: 2 },
        { id: 2, x: 0, y: 2, cols: 2, rows: 2 },
        // in the way, and it is not made smaller
        { id: 3, x: 2, y: 0, cols: 1, rows: 1, resizeEnabled: false }
      ]);
      const handle = component(1).el.querySelector('.handle-se') as HTMLElement;
      handle.dispatchEvent(new MouseEvent('mousedown', { clientX: 198, clientY: 198, bubbles: true }));
      // wider by a column, which is taken, and lower by a row
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: 298, clientY: 98 }));
      fixture.detectChanges();
      for (const item of grid.grid) {
        expect(grid.findItemWithItem(item.$item())).toBe(false);
      }
      document.dispatchEvent(new MouseEvent('mouseup'));
      for (const item of grid.grid) {
        expect(grid.findItemWithItem(item.$item())).toBe(false);
      }
    });

    it('lets an item take the cells another one beside the resized item gives back, in any order of the items', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 3 },
        { id: 2, x: 3, y: 0, cols: 1, rows: 3 },
        { id: 3, x: 0, y: 3, cols: 3, rows: 1 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowUp');
      expect(sizes()).toBe('1:0,0 3x2 | 2:3,0 1x3 | 3:0,2 3x2');
      key(1, 'ArrowLeft');
      key(1, 'ArrowDown');
      // the item below has its own size again: the one on the right has the whole column
      expect(sizes()).toBe('1:0,0 2x3 | 2:2,0 2x3 | 3:0,3 3x1');
      key(1, 'Enter');
    });

    it('does not stretch an item beside the edge out of its aspect ratio', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 2 },
        { id: 2, x: 3, y: 0, cols: 2, rows: 2, itemAspectRatio: 1 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x2 | 2:3,0 2x2');
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 2x2 | 2:3,0 2x2');
    });

    it('grows an item beside the edge only to a size the app allows', () => {
      setup(halves(), { itemValidateCallback: item => item.cols <= 4 });
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      key(1, 'ArrowLeft');
      // five columns are not allowed: four are
      expect(sizes()).toBe('1:0,0 1x1 | 2:2,0 4x1');
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 1x1 | 2:2,0 4x1');
    });

    it('leaves an item beside the edge that is in a stack of a group, which is resized as one', () => {
      setup(
        [
          { id: 1, x: 0, y: 0, cols: 3, rows: 1, layerIndex: 1 },
          { id: 2, x: 3, y: 0, cols: 3, rows: 1, layerIndex: 1, group: 'g' },
          { id: 3, x: 3, y: 0, cols: 3, rows: 1, layerIndex: 2, group: 'g' }
        ],
        { allowMultiLayer: true }
      );
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 3x1 | 3:3,0 3x1');
      key(1, 'Enter');
    });

    it('leaves an item beside the edge alone once the app has given it another place', () => {
      setup([...halves(), { id: 3, x: 0, y: 2, cols: 1, rows: 1 }]);
      key(1, ' ', true);
      // the app moves item 2 down a row, by a new object for it
      host.items.update(items => items.map(item => (item['id'] === 2 ? { ...item, y: 1 } : item)));
      fixture.detectChanges();
      key(1, 'ArrowLeft');
      key(1, 'Escape');
      expect(sizes()).toBe('1:0,0 3x1 | 2:3,1 3x1 | 3:0,2 1x1');
      expect(saved()).toBe('1:0,0 3x1 | 2:3,1 3x1 | 3:0,2 1x1');
    });

    it('takes its cells back from an item beside the edge that got another place during the resize', () => {
      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:2,0 4x1');
      // as a layout that compacts does: the place is written to the object of the app
      component(2).item().y = 1;
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 1x1 | 2:3,1 3x1');
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 1x1 | 2:3,1 3x1');
    });

    it('saves the size an item beside the edge has, also when a layout moved it before the end of the resize', () => {
      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      // as a layout that compacts does: the place in both objects
      component(2).$item().y = 1;
      component(2).item().y = 1;
      key(1, 'Enter');
      expect(saved()).toBe('1:0,0 2x1 | 2:2,1 4x1');
    });

    it('leaves an item beside the edge that other items are not to change, with pushEnabled false', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 1 },
        { id: 2, x: 3, y: 0, cols: 3, rows: 1, pushEnabled: false }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 3x1');
      key(1, 'Enter');
    });

    it('leaves an item that cannot be resized, and one that is not at the edge', () => {
      setup([
        { id: 1, x: 0, y: 0, cols: 3, rows: 1 },
        { id: 2, x: 3, y: 0, cols: 2, rows: 1, resizeEnabled: false },
        { id: 3, x: 4, y: 2, cols: 2, rows: 1 }
      ]);
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 2x1 | 3:4,2 2x1');
      key(1, 'Enter');
    });

    it('does nothing without the option', () => {
      setup(halves(), { resizeNeighbours: false });
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 3x1');
      key(1, 'Enter');
    });

    it('goes on without an item that is taken away during the resize, and puts the others back when the resized one is', () => {
      setup([...halves(), { id: 3, x: 0, y: 1, cols: 3, rows: 1 }]);
      const gone = host.items()[1];
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      host.items.update(items => items.filter(item => item['id'] !== 2));
      fixture.detectChanges();
      key(1, 'ArrowUp');
      key(1, 'Enter');
      expect(gone).toMatchObject({ x: 3, cols: 3 });

      setup(halves());
      key(1, ' ', true);
      key(1, 'ArrowLeft');
      host.items.update(items => items.filter(item => item['id'] !== 1));
      fixture.detectChanges();
      expect(sizes()).toBe('2:3,0 3x1');
    });
  });
}
