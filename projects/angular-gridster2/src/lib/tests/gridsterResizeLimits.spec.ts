import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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

function setup(item: GridsterItemConfig, options: GridsterConfig = {}): GridsterItem {
  const fixture = TestBed.createComponent(LimitsGrid);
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
