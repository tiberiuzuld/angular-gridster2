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
class LayersGrid {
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
    pushItems: true,
    swap: false,
    draggable: { enabled: true, keyboard: true },
    resizable: { enabled: true, keyboard: true },
    itemChangeCallback: item => this.changed.push(item['id'])
  });
  items = signal<GridsterItemConfig[]>([]);
}

/** the push a test runs with, see newPush */
let engine: GridsterConfig = {};
afterEach(() => (engine = {}));
let fixture: ComponentFixture<LayersGrid>;
let host: LayersGrid;
let grid: Gridster;

function setup(items: GridsterItemConfig[], options: GridsterConfig = {}): void {
  fixture = TestBed.createComponent(LayersGrid);
  host = fixture.componentInstance;
  host.items.set(items);
  host.options.update(own => ({ ...own, ...engine, ...options, draggable: { ...own.draggable, ...options.draggable } }));
  fixture.detectChanges();
  grid = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
}

const component = (id: number): GridsterItem => grid.grid.find(item => item.item()['id'] === id)!;

function key(id: number, name: string, shiftKey = false): void {
  component(id).el.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
  fixture.detectChanges();
}

/** where the grid shows each item, during a drag too */
const shown = (): string =>
  grid.grid
    .map(item => `${item.item()['id']}:${item.$item().x},${item.$item().y}`)
    .sort()
    .join(' ');
/** where the items of the app are */
const saved = (): string =>
  host
    .items()
    .map(item => `${item['id']}:${item.x},${item.y}`)
    .sort()
    .join(' ');

describe('items of a group (#710)', () => {
  const pair = (): GridsterItemConfig[] => [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
    { id: 2, x: 1, y: 0, cols: 1, rows: 1, group: 'a' },
    { id: 3, x: 0, y: 2, cols: 1, rows: 1 }
  ];

  it('move together by the same cells, and are saved on the drop', () => {
    setup(pair());
    key(1, ' ');
    key(1, 'ArrowRight');
    key(1, 'ArrowDown');
    expect(shown()).toBe('1:1,1 2:2,1 3:0,2');
    // nothing is written before the drop
    expect(saved()).toBe('1:0,0 2:1,0 3:0,2');
    expect(component(2).el.classList.contains('gridster-item-moving')).toBe(true);
    key(1, ' ');
    expect(saved()).toBe('1:1,1 2:2,1 3:0,2');
    expect(host.changed.sort()).toEqual([1, 2]);
    expect(component(2).el.classList.contains('gridster-item-moving')).toBe(false);
  });

  it('go back together when the drag is cancelled', () => {
    setup(pair());
    key(2, ' ');
    key(2, 'ArrowDown');
    expect(shown()).toBe('1:0,1 2:1,1 3:0,2');
    key(2, 'Escape');
    expect(shown()).toBe('1:0,0 2:1,0 3:0,2');
    expect(saved()).toBe('1:0,0 2:1,0 3:0,2');
    expect(host.changed).toEqual([]);
  });

  it('stay in the grid: the dragged item stops where another of the group would leave it', () => {
    setup(pair());
    // item 2 is right of item 1: item 1 cannot go left, and 5 columns right is the edge for item 2
    key(1, ' ');
    for (let i = 0; i < 6; i++) {
      key(1, 'ArrowRight');
    }
    expect(shown()).toBe('1:4,0 2:5,0 3:0,2');
    key(1, ' ');
    expect(saved()).toBe('1:4,0 2:5,0 3:0,2');
  });

  it('stop at an item that is not of the group and in the way of one that is not dragged', () => {
    setup([
      { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
      { id: 2, x: 0, y: 1, cols: 1, rows: 1, group: 'a' },
      // right of item 2, and it cannot be pushed
      { id: 3, x: 1, y: 1, cols: 1, rows: 1, dragEnabled: false }
    ]);
    key(1, ' ');
    key(1, 'ArrowRight');
    expect(shown()).toBe('1:0,0 2:0,1 3:1,1');
    key(1, 'ArrowDown');
    expect(shown()).toBe('1:0,1 2:0,2 3:1,1');
    key(1, ' ');
  });

  it('are not pushed by the item of their group that is dragged, which pushes the others', () => {
    setup([
      { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
      { id: 2, x: 0, y: 1, cols: 1, rows: 1, group: 'a' },
      { id: 3, x: 1, y: 0, cols: 1, rows: 1 }
    ]);
    key(1, ' ');
    key(1, 'ArrowRight');
    const three = component(3).$item();
    expect(component(1).$item().x).toBe(1);
    expect(component(2).$item()).toMatchObject({ x: 1, y: 1 });
    expect(three.x !== 1 || three.y !== 0).toBe(true);
    expect(grid.checkCollision(three)).toBe(false);
    key(1, ' ');
  });

  it('can be one above the other on layers', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 2, rows: 2, group: 'a', layerIndex: 0 },
        { id: 2, x: 0, y: 0, cols: 1, rows: 1, group: 'a', layerIndex: 1 }
      ],
      { allowMultiLayer: true }
    );
    key(2, ' ');
    key(2, 'ArrowRight');
    key(2, 'ArrowRight');
    key(2, ' ');
    expect(saved()).toBe('1:2,0 2:2,0');
  });

  it('do not move with an item of another group, or of none', () => {
    setup([
      { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
      { id: 2, x: 0, y: 2, cols: 1, rows: 1, group: 'b' },
      { id: 3, x: 3, y: 3, cols: 1, rows: 1 }
    ]);
    key(1, ' ');
    key(1, 'ArrowRight');
    key(1, ' ');
    expect(saved()).toBe('1:1,0 2:0,2 3:3,3');
    key(3, ' ');
    key(3, 'ArrowLeft');
    key(3, ' ');
    expect(saved()).toBe('1:1,0 2:0,2 3:2,3');
  });

  it('do not move together with insertLine', () => {
    setup(pair(), { draggable: { insertLine: true } });
    key(1, ' ');
    key(1, 'ArrowDown');
    key(1, ' ');
    expect(saved()).toBe('1:0,1 2:1,0 3:0,2');
  });

  it('are dragged onto the cells of an item of another grid that is over this one without an error', () => {
    setup(pair());
    // as GridsterGuest has it: no object of the app
    grid.guest = { $item: () => ({ x: 0, y: 1, cols: 1, rows: 1 }), gridster: grid } as never;
    key(1, ' ');
    expect(() => key(1, 'ArrowDown')).not.toThrow();
    key(1, 'Escape');
    grid.guest = null;
  });

  it('are moved out of the way of an item of their group that is inserted, with insertLine', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
        { id: 2, x: 0, y: 2, cols: 1, rows: 1, group: 'a' },
        { id: 3, x: 0, y: 1, cols: 1, rows: 1 }
      ],
      { draggable: { insertLine: true } }
    );
    key(1, ' ');
    key(1, 'ArrowDown');
    key(1, ' ');
    expect(saved()).toBe('1:0,2 2:0,3 3:0,1');
  });
});

describe('a group and an item taken away during the drag', () => {
  const pair = (): GridsterItemConfig[] => [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
    { id: 2, x: 1, y: 0, cols: 1, rows: 1, group: 'a' },
    { id: 3, x: 0, y: 2, cols: 1, rows: 1 }
  ];
  const remove = (id: number): void => {
    host.items.update(items => items.filter(item => item['id'] !== id));
    fixture.detectChanges();
  };

  it('puts the others back where they were when the dragged item is taken away', () => {
    setup(pair());
    key(1, ' ');
    key(1, 'ArrowDown');
    expect(shown()).toBe('1:0,1 2:1,1 3:0,2');
    remove(1);
    expect(shown()).toBe('2:1,0 3:0,2');
    expect(saved()).toBe('2:1,0 3:0,2');
    expect(component(2).el.classList.contains('gridster-item-moving')).toBe(false);
    expect(grid.dragInProgress).toBe(false);
  });

  it('goes on without an item of the group that is taken away, and does not write to it', () => {
    setup(pair());
    const gone = host.items()[1];
    key(1, ' ');
    key(1, 'ArrowDown');
    remove(2);
    key(1, 'ArrowRight');
    key(1, ' ');
    expect(saved()).toBe('1:1,1 3:0,2');
    expect(gone).toMatchObject({ x: 1, y: 0 });
    expect(host.changed).toEqual([1]);
  });

  it('puts the stack back at its size when the resized item is taken away', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 2, rows: 2, group: 'a', layerIndex: 0 },
        { id: 2, x: 0, y: 0, cols: 1, rows: 1, group: 'a', layerIndex: 1 }
      ],
      { allowMultiLayer: true }
    );
    key(1, ' ', true);
    key(1, 'ArrowRight');
    expect(component(2).$item().cols).toBe(2);
    remove(1);
    expect(component(2).$item()).toMatchObject({ x: 0, y: 0, cols: 1, rows: 1 });
    expect(grid.dragInProgress).toBe(false);
  });
});

describe('an item taken away before its interaction is over', () => {
  const remove = (id: number): void => {
    host.items.update(items => items.filter(item => item['id'] !== id));
    fixture.detectChanges();
  };

  it('does not start the drag of a press that waits for delayStart', () => {
    vi.useFakeTimers();
    try {
      setup([{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }], { draggable: { delayStart: 500 } });
      const el = component(1).el;
      el.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 10, bubbles: true }));
      remove(1);
      expect(() => vi.advanceTimersByTime(600)).not.toThrow();
      expect(grid.dragInProgress).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start a drag after two presses that wait for delayStart, as of two fingers', () => {
    vi.useFakeTimers();
    try {
      setup([{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }], { draggable: { delayStart: 500 } });
      const el = component(1).el;
      el.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 10, bubbles: true }));
      el.dispatchEvent(new MouseEvent('mousedown', { clientX: 20, clientY: 20, bubbles: true }));
      remove(1);
      expect(() => vi.advanceTimersByTime(600)).not.toThrow();
      expect(grid.dragInProgress).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start the resize of a press that waits for delayStart', () => {
    vi.useFakeTimers();
    try {
      setup([{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }], { resizable: { enabled: true, delayStart: 500 } });
      const handle = component(1).el.querySelector('.handle-se') as HTMLElement;
      handle.dispatchEvent(new MouseEvent('mousedown', { clientX: 95, clientY: 95, bubbles: true }));
      remove(1);
      expect(() => vi.advanceTimersByTime(600)).not.toThrow();
      expect(grid.dragInProgress).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts the items it pushed back when it goes while the stop callback has not decided', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 1, y: 0, cols: 1, rows: 1 }
      ],
      // never decides
      { draggable: { stop: () => new Promise<void>(() => undefined) } }
    );
    key(1, ' ');
    key(1, 'ArrowRight');
    const pushed = component(2).$item();
    expect(pushed.x !== 1 || pushed.y !== 0).toBe(true);
    key(1, ' ');
    remove(1);
    expect(component(2).$item()).toMatchObject({ x: 1, y: 0 });
    expect(saved()).toBe('2:1,0');
  });
});

describe('an item taken away that another one was moved for', () => {
  const remove = (id: number): void => {
    host.items.update(items => items.filter(item => item['id'] !== id));
    fixture.detectChanges();
  };

  it('is not written to, or reported, when it was swapped with the dragged item', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { pushItems: false, swap: true }
    );
    const gone = host.items()[1];
    key(1, ' ');
    key(1, 'ArrowRight');
    expect(component(2).$item().x).toBe(0);
    remove(2);
    key(1, ' ');
    expect(gone).toMatchObject({ x: 1, y: 0 });
    expect(host.changed).toEqual([1]);
  });

  for (const newPush of [false, true]) {
    it(`is not written to, or reported, when it was pushed by a resize${newPush ? ', with newPush' : ''}`, () => {
      engine = { newPush };
      setup(
        [
          { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
          { id: 2, x: 1, y: 0, cols: 2, rows: 1 }
        ],
        { pushItems: false, pushResizeItems: true }
      );
      const gone = host.items()[1];
      key(1, ' ', true);
      key(1, 'ArrowRight');
      expect(component(2).$item()).toMatchObject({ x: 2, cols: 1 });
      remove(2);
      key(1, 'Enter');
      expect(gone).toMatchObject({ x: 1, cols: 2 });
      expect(host.changed).toEqual([1]);
    });
  }

  it('takes its insert line with it when it goes while its stop callback has not decided', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 1, y: 0, cols: 1, rows: 1 }
      ],
      { draggable: { insertLine: true, stop: () => new Promise<void>(() => undefined) } }
    );
    key(1, ' ');
    key(1, 'ArrowRight');
    expect(grid.insertLine).not.toBeNull();
    key(1, ' ');
    expect(grid.insertLine).not.toBeNull();
    remove(1);
    expect(grid.insertLine).toBeNull();
  });

  it('leaves the drag the grid is in alone when it goes while its stop callback has not decided', () => {
    setup(
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 3, y: 3, cols: 1, rows: 1 }
      ],
      { draggable: { stop: () => new Promise<void>(() => undefined) } }
    );
    key(1, ' ');
    key(1, 'ArrowRight');
    key(1, ' ');
    // as an item of another grid that is dragged over this one
    grid.dragInProgress = true;
    grid.movingItem = component(2).$item();
    remove(1);
    expect(grid.dragInProgress).toBe(true);
    expect(grid.movingItem).toBe(component(2).$item());
    grid.dragInProgress = false;
    grid.movingItem = null;
  });
});

describe('a resize in a group (#710)', () => {
  /** the place and size the grid shows for each item */
  const sizes = (): string =>
    grid.grid
      .map(item => `${item.item()['id']}:${item.$item().x},${item.$item().y} ${item.$item().cols}x${item.$item().rows}`)
      .sort()
      .join(' | ');
  const stack = (): GridsterItemConfig[] => [
    { id: 1, x: 0, y: 0, cols: 2, rows: 2, group: 'a', layerIndex: 0 },
    { id: 2, x: 0, y: 0, cols: 1, rows: 1, group: 'a', layerIndex: 1 },
    // of the group, but beside the stack
    { id: 3, x: 0, y: 3, cols: 1, rows: 1, group: 'a', layerIndex: 0 },
    // on the layer of item 2, three columns right of it, and not to be pushed
    { id: 4, x: 3, y: 0, cols: 1, rows: 1, layerIndex: 1, dragEnabled: false }
  ];

  it('moves the same edge of the items over and under the resized one by the same cells', () => {
    setup(stack(), { allowMultiLayer: true });
    key(1, ' ', true);
    key(1, 'ArrowRight');
    key(1, 'ArrowDown');
    expect(sizes()).toBe('1:0,0 3x3 | 2:0,0 2x2 | 3:0,3 1x1 | 4:3,0 1x1');
    key(1, 'Enter');
    expect(host.items().map(item => `${item.cols}x${item.rows}`)).toEqual(['3x3', '2x2', '1x1', '1x1']);
    expect(host.changed.sort()).toEqual([1, 2]);
  });

  it('stops where one of them would be on an item that is not of the group', () => {
    setup(stack(), { allowMultiLayer: true });
    key(2, ' ', true);
    key(2, 'ArrowRight');
    key(2, 'ArrowRight');
    // item 2 would reach item 4 with a third column
    key(2, 'ArrowRight');
    expect(sizes()).toBe('1:0,0 4x2 | 2:0,0 3x1 | 3:0,3 1x1 | 4:3,0 1x1');
    key(2, 'Enter');
  });

  it('stops at the smallest size of one of them', () => {
    setup(stack(), { allowMultiLayer: true });
    key(1, ' ', true);
    key(1, 'ArrowLeft');
    // item 2 is one column wide
    expect(sizes()).toBe('1:0,0 2x2 | 2:0,0 1x1 | 3:0,3 1x1 | 4:3,0 1x1');
    key(1, 'Enter');
  });

  it('gives all of them their size back when the resize is cancelled', () => {
    setup(stack(), { allowMultiLayer: true });
    key(1, ' ', true);
    key(1, 'ArrowDown');
    expect(sizes()).toBe('1:0,0 2x3 | 2:0,0 1x2 | 3:0,3 1x1 | 4:3,0 1x1');
    key(1, 'Escape');
    expect(sizes()).toBe('1:0,0 2x2 | 2:0,0 1x1 | 3:0,3 1x1 | 4:3,0 1x1');
    expect(host.changed).toEqual([]);
  });

  it('resizes only the item itself when the others of its group are beside it', () => {
    setup([
      { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
      { id: 2, x: 3, y: 0, cols: 1, rows: 1, group: 'a' }
    ]);
    key(1, ' ', true);
    key(1, 'ArrowRight');
    key(1, 'Enter');
    expect(sizes()).toBe('1:0,0 2x1 | 2:3,0 1x1');
  });
});

describe('the focused layer (#763)', () => {
  const layers = (): GridsterItemConfig[] => [
    { id: 1, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 0 },
    { id: 2, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 1 },
    { id: 3, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 2 },
    // on the default layer
    { id: 4, x: 3, y: 0, cols: 1, rows: 1 }
  ];
  const z = (id: number): number => Number(component(id).el.style.zIndex);
  const focused = (): number[] =>
    grid.grid
      .filter(item => item.el.classList.contains('gridster-item-layer-focused'))
      .map(item => item.item()['id'] as number)
      .sort();

  it('stacks the layers by their index with no layer focused', () => {
    setup(layers(), { allowMultiLayer: true });
    expect(z(1)).toBeLessThan(z(2));
    expect(z(2)).toBeLessThan(z(3));
    expect(focused()).toEqual([]);
    expect(grid.el.classList.contains('gridster-layer-focused')).toBe(false);
  });

  it('shows the items of the focused layer above all the others, and marks them', () => {
    setup(layers(), { allowMultiLayer: true, focusedLayerIndex: 0 });
    expect(z(1)).toBeGreaterThan(z(3));
    expect(z(1)).toBeGreaterThan(z(2));
    // the others keep their order
    expect(z(2)).toBeLessThan(z(3));
    expect(focused()).toEqual([1, 4]);
    expect(grid.el.classList.contains('gridster-layer-focused')).toBe(true);
  });

  it('follows a change of the option, and of the layer of an item', () => {
    setup(layers(), { allowMultiLayer: true, focusedLayerIndex: 1 });
    expect(focused()).toEqual([2]);
    host.options.update(own => ({ ...own, focusedLayerIndex: 2 }));
    fixture.detectChanges();
    expect(focused()).toEqual([3]);
    expect(z(3)).toBeGreaterThan(z(2));
    component(1).bringToFront(2);
    fixture.detectChanges();
    expect(focused()).toEqual([1, 3]);
    host.options.update(own => ({ ...own, focusedLayerIndex: null }));
    fixture.detectChanges();
    expect(focused()).toEqual([]);
    expect(grid.el.classList.contains('gridster-layer-focused')).toBe(false);
  });

  it('keeps an item that is dragged above the rest of the focused layer, and below nothing', () => {
    setup(layers(), { allowMultiLayer: true, focusedLayerIndex: 0 });
    const rest = z(1);
    key(1, ' ');
    expect(z(1)).toBe(rest + 1);
    key(1, 'Escape');
    expect(z(1)).toBe(rest);
  });

  it('does nothing without allowMultiLayer', () => {
    setup(layers(), { focusedLayerIndex: 0 });
    expect(focused()).toEqual([]);
    expect(grid.el.classList.contains('gridster-layer-focused')).toBe(false);
  });
});
