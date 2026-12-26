import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { DirTypes, GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options()"><gridster-item [item]="item()" /></gridster>`
})
class LimitsGrid {
  options = signal<GridsterConfig>({
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 10,
    mobileBreakpoint: 0,
    minCols: 4,
    maxCols: 4,
    minRows: 3,
    maxRows: 3,
    disableScrollHorizontal: true,
    disableScrollVertical: true,
    resizable: { enabled: true, handles: { s: true, e: true, n: true, w: true, se: true, ne: true, sw: true, nw: true } }
  });
  item = signal<GridsterItemConfig>({ x: 0, y: 0, cols: 1, rows: 1 });
}

/** a column or a row: 100px and the margin */
const CELL = 110;

/** the grid of the last setup() */
let fixture: ComponentFixture<LimitsGrid>;

function setup(item: GridsterItemConfig, options: GridsterConfig = {}): GridsterItem {
  fixture = TestBed.createComponent(LimitsGrid);
  fixture.componentInstance.item.set(item);
  fixture.componentInstance.options.update(own => ({ ...own, ...options }));
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  fixture.detectChanges();
  return grid.grid[0];
}

const mouse = (target: EventTarget, type: string, x: number, y: number): boolean =>
  target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true, cancelable: true }));

/** drags a handle by cells, in one move for each place given, and does not drop it */
function pull(item: GridsterItem, handle: string, ...places: [number, number][]): void {
  mouse(item.el.querySelector(`.handle-${handle}`)!, 'mousedown', 1000, 1000);
  for (const [x, y] of places) {
    mouse(document, 'mousemove', 1000 + x * CELL, 1000 + y * CELL);
  }
}

function resize(item: GridsterItem, handle: string, ...places: [number, number][]): string {
  pull(item, handle, ...places);
  const [x, y] = places[places.length - 1];
  mouse(document, 'mouseup', 1000 + x * CELL, 1000 + y * CELL);
  const { x: column, y: row, cols, rows } = item.$item();
  return `${column},${row} ${cols}x${rows}`;
}

for (const pushItems of [false, true]) {
  describe(`resize at the last column and row (#1048)${pushItems ? ', with pushItems' : ''}`, () => {
    it('reaches the last column', () => {
      expect(resize(setup({ x: 1, y: 0, cols: 1, rows: 1 }, { pushItems }), 'e', [2, 0])).toBe('1,0 3x1');
    });

    it('reaches the last row', () => {
      expect(resize(setup({ x: 0, y: 1, cols: 1, rows: 1 }, { pushItems }), 's', [0, 1])).toBe('0,1 1x2');
    });

    it('reaches the last column in a right-to-left grid', () => {
      const item = setup({ x: 1, y: 0, cols: 1, rows: 1 }, { pushItems, dirType: DirTypes.RTL });
      expect(resize(item, 'w', [-2, 0])).toBe('1,0 3x1');
    });

    it('makes an item in the last column taller, and one in the last row wider', () => {
      expect(resize(setup({ x: 3, y: 0, cols: 1, rows: 1 }, { pushItems }), 'se', [0, 1])).toBe('3,0 1x2');
      expect(resize(setup({ x: 0, y: 2, cols: 1, rows: 1 }, { pushItems }), 'se', [1, 0])).toBe('0,2 2x1');
      expect(resize(setup({ x: 3, y: 1, cols: 1, rows: 1 }, { pushItems }), 'ne', [0, -1])).toBe('3,0 1x2');
      expect(resize(setup({ x: 1, y: 2, cols: 1, rows: 1 }, { pushItems }), 'sw', [-1, 0])).toBe('0,2 2x1');
    });

    it('still does so with the pointer out of the grid along the other axis', () => {
      expect(resize(setup({ x: 3, y: 0, cols: 1, rows: 1 }, { pushItems }), 'se', [2, 0], [2, 1])).toBe('3,0 1x2');
      expect(resize(setup({ x: 0, y: 2, cols: 1, rows: 1 }, { pushItems }), 'se', [0, 2], [1, 2])).toBe('0,2 2x1');
    });

    it('stops at the last column and row, also as it is drawn', () => {
      const item = setup({ x: 1, y: 1, cols: 1, rows: 1 }, { pushItems });
      pull(item, 'se', [6, 6]);
      expect(item.$item()).toMatchObject({ x: 1, y: 1, cols: 3, rows: 2 });
      expect(item.el.style.width).toBe(`${3 * CELL - 10}px`);
      expect(item.el.style.height).toBe(`${2 * CELL - 10}px`);
      mouse(document, 'mouseup', 1000, 1000);
    });

    it('lets an item with an aspect ratio fill the grid', () => {
      const item = setup({ x: 0, y: 0, cols: 1, rows: 1, itemAspectRatio: 1 }, { pushItems, minCols: 3, maxCols: 3 });
      expect(resize(item, 'se', [1, 1], [2, 2])).toBe('0,0 3x3');
    });

    describe('with an aspect ratio, pulled past the edge in one move', () => {
      const square = { minCols: 4, maxCols: 4, minRows: 4, maxRows: 4, pushItems };
      const far: [number, number] = [6, 6];

      it('takes the largest size that fits beside the start of the item', () => {
        const ratio = { cols: 1, rows: 1, itemAspectRatio: 1 };
        expect(resize(setup({ x: 1, y: 0, ...ratio }, square), 'se', far)).toBe('1,0 3x3');
        expect(resize(setup({ x: 0, y: 1, ...ratio }, square), 'se', far)).toBe('0,1 3x3');
        expect(resize(setup({ x: 1, y: 0, ...ratio }, square), 'e', far)).toBe('1,0 3x3');
        expect(resize(setup({ x: 0, y: 0, cols: 1, rows: 2, itemAspectRatio: 0.5 }, square), 'se', far)).toBe('0,0 2x4');
      });

      it('does so in cells that are not square, or not of whole pixels', () => {
        const item = { x: 1, y: 1, cols: 1, rows: 1, itemAspectRatio: 1 };
        expect(resize(setup(item, { ...square, fixedColWidth: 50 }), 'se', far)).toBe('1,1 3x3');
        expect(resize(setup(item, { ...square, fixedColWidth: 50, maxCols: 10 }), 'se', far)).toBe('1,1 3x3');
        expect(resize(setup(item, { ...square, fixedColWidth: 77.8, fixedRowHeight: 77.8 }), 'se', far)).toBe('1,1 3x3');
      });

      it('keeps the edges that the handle does not move', () => {
        const ratio = { cols: 1, rows: 1, itemAspectRatio: 1 };
        expect(resize(setup({ x: 2, y: 2, ...ratio }, square), 'nw', [-6, -6])).toBe('0,0 3x3');
        expect(resize(setup({ x: 2, y: 3, ...ratio }, square), 'nw', [-6, -6])).toBe('0,1 3x3');
        expect(resize(setup({ x: 1, y: 2, ...ratio }, square), 'ne', [6, -6])).toBe('1,0 3x3');
        expect(resize(setup({ x: 2, y: 1, ...ratio }, square), 'sw', [-6, 6])).toBe('0,1 3x3');
      });

      it('is drawn no larger than the size it takes', () => {
        const places: [GridsterItemConfig, string][] = [
          [{ x: 1, y: 0, cols: 1, rows: 1 }, 'se'],
          [{ x: 0, y: 1, cols: 1, rows: 1 }, 'e'],
          [{ x: 0, y: 1, cols: 1, rows: 1 }, 'se']
        ];
        for (const [place, handle] of places) {
          const item = setup({ ...place, itemAspectRatio: 1 }, square);
          pull(item, handle, far);
          expect(item.$item()).toMatchObject({ cols: 3, rows: 3 });
          expect(parseFloat(item.el.style.width)).toBeCloseTo(3 * CELL - 10);
          expect(parseFloat(item.el.style.height)).toBeCloseTo(3 * CELL - 10);
          mouse(document, 'mouseup', 1000, 1000);
        }
      });

      it('keeps its size while it is made smaller by less than a step of its ratio, as away from the edge', () => {
        const item = { x: 0, y: 0, cols: 6, rows: 4, itemAspectRatio: 1.5 };
        const wide = { ...square, minCols: 8, maxCols: 8 };
        expect(resize(setup(item, wide), 'se', [-1.2, -0.8])).toBe('0,0 6x4');
        expect(resize(setup(item, { ...wide, maxCols: 12, maxRows: 8 }), 'se', [-1.2, -0.8])).toBe('0,0 6x4');
        expect(resize(setup(item, wide), 'se', [-1.2, -0.8], [-3, -2])).toBe('0,0 3x2');
      });
    });
  });
}

/** drags a handle to fractions of a cell of the grid the item is in, and drops it there */
function resizeBy(item: GridsterItem, handle: string, ...places: [number, number][]): string {
  const grid = item.gridster;
  const at = ([x, y]: [number, number]): [number, number] => [1000 + x * grid.curColWidth, 1000 + y * grid.curRowHeight];
  mouse(item.el.querySelector(`.handle-${handle}`)!, 'mousedown', 1000, 1000);
  for (const place of places) {
    mouse(document, 'mousemove', ...at(place));
  }
  mouse(document, 'mouseup', ...at(places[places.length - 1]));
  const { x, y, cols, rows } = item.item();
  return `${x},${y} ${cols}x${rows}`;
}

const sized = (columns: number, rows: number, options: GridsterConfig = {}): GridsterConfig => ({
  minCols: columns,
  maxCols: columns,
  minRows: rows,
  maxRows: rows,
  ...options
});

describe('resize rounding', () => {
  it('does not change the size of an item whose handle is pressed and not moved, in cells of a fraction of a pixel', () => {
    const rows = { margin: 0, fixedRowHeight: 33.3, ignoreMarginInRow: true };
    expect(resizeBy(setup({ x: 0, y: 2, cols: 6, rows: 5 }, sized(8, 8, rows)), 'se', [0, 0])).toBe('0,2 6x5');
    expect(resizeBy(setup({ x: 0, y: 2, cols: 6, rows: 5 }, sized(8, 8, rows)), 'se', [0.02, 0.02], [0, 0])).toBe('0,2 6x5');
    const ratio = { x: 1, y: 0, cols: 1, rows: 1, itemAspectRatio: 1 };
    expect(resizeBy(setup(ratio, sized(6, 2, { margin: 0, fixedRowHeight: 33.3 })), 's', [0, 0])).toBe('1,0 1x1');
  });

  it('makes an item only taller when its bottom edge is pulled straight down, at any column width', () => {
    for (const pushItems of [false, true]) {
      // a column width of a grid that fits its element: one in ten of them rounded the right edge to the next cell
      for (let width = 40; width < 62; width += 0.731) {
        const item = setup({ x: 4, y: 1, cols: 3, rows: 1 }, sized(12, 12, { fixedColWidth: width, pushItems }));
        expect(resizeBy(item, 'se', [0, 1]), `column of ${width}px, pushItems ${pushItems}`).toBe('4,1 3x2');
      }
    }
  });
});

describe('resize to the largest size of an item (maxItemCols, maxItemRows)', () => {
  it('makes an item at its largest height wider with a corner pulled past that height', () => {
    const limits = { maxItemCols: 4, maxItemRows: 6 };
    expect(resizeBy(setup({ x: 0, y: 0, cols: 3, rows: 6, ...limits }, sized(5, 7)), 'se', [1, 1])).toBe('0,0 4x6');
    expect(resizeBy(setup({ x: 0, y: 0, cols: 3, rows: 6, ...limits }, sized(20, 20)), 'se', [1, 1])).toBe('0,0 4x6');
    expect(resizeBy(setup({ x: 2, y: 1, cols: 3, rows: 6, ...limits }, sized(20, 20)), 'nw', [-1, -1])).toBe('1,1 4x6');
  });

  it('makes an item at its largest width taller with a corner pulled past that width', () => {
    const limits = { maxItemCols: 6, maxItemRows: 4 };
    expect(resizeBy(setup({ x: 0, y: 0, cols: 6, rows: 3, ...limits }, sized(7, 20)), 'se', [1, 1])).toBe('0,0 6x4');
    expect(resizeBy(setup({ x: 1, y: 2, cols: 6, rows: 3, ...limits }, sized(20, 20)), 'sw', [-1, 1])).toBe('1,2 6x4');
  });

  it('gives an item with an aspect ratio its largest size when pulled far past it in one move', () => {
    const item = { x: 0, y: 0, cols: 1, rows: 2, itemAspectRatio: 0.5, maxItemRows: 4 };
    for (const rows of [8, 20]) {
      expect(resizeBy(setup(item, sized(20, rows)), 'se', [9, 9])).toBe('0,0 2x4');
    }
  });
});

describe('resize of an item with an aspect ratio in cells that are not square', () => {
  for (const pushItems of [false, true]) {
    it(`keeps the edges the handle does not move${pushItems ? ', with pushItems' : ''}`, () => {
      for (const [handle, sign] of [
        ['sw', -2],
        ['nw', 2]
      ] as const) {
        for (let step = 1; step <= 60; step++) {
          const by = step / 20;
          const item = setup({ x: 0, y: 3, cols: 3, rows: 6, itemAspectRatio: 0.5 }, sized(12, 12, { fixedColWidth: 77.8, pushItems }));
          const [place, size] = resizeBy(item, handle, [by, sign * by]).split(' ');
          const [x, y] = place.split(',').map(Number);
          const [cols, rows] = size.split('x').map(Number);
          expect(x + cols, `${handle} by ${by}`).toBe(3);
          if (handle === 'nw') {
            expect(y + rows, `${handle} by ${by}`).toBe(9);
          }
        }
      }
    });

    it(`is made smaller by a step of its ratio${pushItems ? ', with pushItems' : ''}`, () => {
      for (const cells of [{}, { fixedColWidth: 77.8 }, { fixedColWidth: 50, fixedRowHeight: 60 }]) {
        const square = { x: 2, y: 2, cols: 2, rows: 2, itemAspectRatio: 1 };
        expect(resizeBy(setup(square, sized(8, 8, { ...cells, pushItems })), 'se', [-1, -1]), JSON.stringify(cells)).toBe('2,2 1x1');
        expect(resizeBy(setup(square, sized(4, 4, { ...cells, pushItems })), 's', [0, -1]), JSON.stringify(cells)).toBe('2,2 1x1');
        const wide = { x: 0, y: 2, cols: 4, rows: 2, itemAspectRatio: 2 };
        expect(resizeBy(setup(wide, sized(4, 4, { ...cells, pushItems })), 'e', [-2, 0]), JSON.stringify(cells)).toBe('0,2 2x1');
      }
    });
  }
});

describe('resize to the largest size of an item in cells that change size during the resize', () => {
  it('stops the edge at the largest size in the cells as they are now', () => {
    const item = setup({ x: 0, y: 0, cols: 1, rows: 1, maxItemRows: 4, maxItemCols: 4 }, sized(20, 20));
    const grid = item.gridster;
    mouse(item.el.querySelector('.handle-se')!, 'mousedown', 1000, 1000);
    // the grid lays out anew during the resize, as a grid that fits its element does when it grows
    grid.curRowHeight = 200;
    grid.curColWidth = 200;
    mouse(document, 'mousemove', 3000, 3000);
    expect(item.$item()).toMatchObject({ cols: 4, rows: 4 });
    expect(item.el.style.height).toBe(`${4 * 200 - 10}px`);
    mouse(document, 'mouseup', 3000, 3000);
  });

  it('does so for an item away from the start of the grid, by every corner', () => {
    const corners: [string, number, string][] = [
      ['se', 1, '5,5 4x4'],
      ['nw', -1, '2,2 4x4'],
      ['ne', 1, '5,2 4x4'],
      ['sw', 1, '2,5 4x4']
    ];
    for (const [handle, , want] of corners) {
      const item = setup({ x: 5, y: 5, cols: 1, rows: 1, maxItemRows: 4, maxItemCols: 4 }, sized(20, 20));
      const grid = item.gridster;
      mouse(item.el.querySelector(`.handle-${handle}`)!, 'mousedown', 1000, 1000);
      grid.curRowHeight = 200;
      grid.curColWidth = 200;
      const x = handle.includes('w') ? -1 : 1,
        y = handle.includes('n') ? -1 : 1;
      mouse(document, 'mousemove', 1000 + x * 3000, 1000 + y * 3000);
      mouse(document, 'mouseup', 1000 + x * 3000, 1000 + y * 3000);
      const { x: column, y: row, cols, rows } = item.item();
      expect(`${column},${row} ${cols}x${rows}`, handle).toBe(want);
    }
  });

  it('draws an item stopped by the nw handle at its cells', () => {
    const item = setup({ x: 5, y: 5, cols: 1, rows: 1, maxItemRows: 4, maxItemCols: 4 }, sized(20, 20));
    const grid = item.gridster;
    mouse(item.el.querySelector('.handle-nw')!, 'mousedown', 1000, 1000);
    grid.curRowHeight = 200;
    grid.curColWidth = 200;
    mouse(document, 'mousemove', -2000, -2000);
    expect(item.$item()).toMatchObject({ x: 2, y: 2, cols: 4, rows: 4 });
    // at column and row 2 of 200px
    expect(item.el.style.transform).toContain('400px, 400px');
    mouse(document, 'mouseup', -2000, -2000);
  });
});

describe('resize of an item larger than its largest size', () => {
  /** an item of 2x3 in a grid whose app then lowers the largest size of its items to 1x1 */
  const over = (x: number, y: number): GridsterItem => {
    const item = setup({ x, y, cols: 2, rows: 3 }, sized(20, 20));
    fixture.componentInstance.options.update(own => ({ ...own, maxItemRows: 1, maxItemCols: 1 }));
    fixture.detectChanges();
    return item;
  };

  it('keeps its size when a handle is moved a little', () => {
    expect(resizeBy(over(0, 0), 'se', [0.01, 0.01])).toBe('0,0 2x3');
    expect(resizeBy(over(4, 4), 'nw', [-0.01, -0.01])).toBe('4,4 2x3');
  });

  it('is held to the size the grid gave it, where the app asked for a larger one', () => {
    const item = setup({ x: 0, y: 0, cols: 1, rows: 3, maxItemRows: 1 }, sized(20, 20));
    expect(item.$item().rows).toBe(1);
    expect(resizeBy(item, 'se', [1, 1])).toBe('0,0 2x1');
  });

  it('does not grow past the size it has', () => {
    expect(resizeBy(over(0, 0), 'se', [3, 3])).toBe('0,0 2x3');
  });
});
