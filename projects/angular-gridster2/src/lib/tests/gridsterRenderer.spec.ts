import { signal } from '@angular/core';

import type { Gridster } from '../gridster';
import { GridsterRenderer } from '../gridsterRenderer';

describe('gridsterRenderer service', () => {
  it('keeps display grid rows inside the usable width without outer margin', () => {
    const gridster = {
      $options: signal({
        margin: 20,
        outerMargin: false,
        useTransformPositioning: true
      }),
      gridColumns: new Array(24),
      curColWidth: 25,
      curRowHeight: 61
    } as unknown as Gridster;
    const renderer = new GridsterRenderer(gridster);

    expect(renderer.getGridRowStyle(0).width).toBe('580px');
  });

  describe('outer margins of the last column', () => {
    function render(options: Record<string, unknown>, mobile = false): Record<string, string | null> {
      const styles: Record<string, string | null> = {};
      const gridster = {
        $options: signal({
          margin: 10,
          outerMargin: true,
          outerMarginBottom: null,
          outerMarginRight: null,
          dirType: 'ltr',
          useTransformPositioning: false,
          ...options
        }),
        mobile,
        columns: 2,
        rows: 5,
        curColWidth: 100,
        curRowHeight: 100,
        curWidth: 200
      };
      const renderer = new GridsterRenderer(gridster as never);
      const domRenderer = { setStyle: (_el: unknown, name: string, value: string | null) => (styles[name] = value) };

      renderer.updateItem({} as never, { x: 1, y: 0, cols: 1, rows: 1 }, domRenderer as never);
      return styles;
    }

    it('does not give the last row and column margins, the spacer extends the grid instead', () => {
      const styles = render({ outerMarginRight: 30, outerMarginBottom: 40 });

      expect(styles['margin-right']).toBeNull();
      expect(styles['margin-bottom']).toBeNull();
    });

    it('clears the leading margin of the configured direction in mobile mode', () => {
      const styles = render({ dirType: 'rtl' }, true);

      expect(styles['margin-left']).toBe('');
      expect(styles['margin-right']).toBeUndefined();
    });
  });

  it('ends display grid rows with the last column when the grid has an outer margin', () => {
    const gridster = {
      $options: signal({ margin: 10, outerMargin: true, useTransformPositioning: true }),
      gridColumns: new Array(4),
      gridRows: new Array(2),
      curColWidth: 100,
      curRowHeight: 50
    };
    const renderer = new GridsterRenderer(gridster as never);

    // 4 columns of 90px with three 10px gaps
    expect(renderer.getGridRowStyle(0).width).toBe('390px');
    expect(renderer.getGridColumnStyle(3).width).toBe('90px');
  });

  describe('spacer', () => {
    function spacer(options: Record<string, unknown>, state: Record<string, unknown> = {}): Record<string, string> {
      const gridster = {
        $options: signal({
          gridType: 'fixed',
          margin: 10,
          outerMargin: true,
          outerMarginTop: null,
          outerMarginRight: null,
          outerMarginBottom: null,
          outerMarginLeft: null,
          setGridSize: false,
          dirType: 'ltr',
          ...options
        }),
        mobile: false,
        minSized: { x: false, y: false },
        columns: 4,
        rows: 3,
        curColWidth: 100,
        curRowHeight: 50,
        ...state
      };
      return new GridsterRenderer(gridster as never).getSpacerStyle();
    }

    it('ends one outer margin after the last row and column', () => {
      // 4 columns of 100px less the last gap, and a 10px outer margin on each side
      expect(spacer({})).toMatchObject({ display: 'block', width: '410px', height: '160px', left: '0' });
      expect(spacer({ outerMarginRight: 30, outerMarginBottom: 40 })).toMatchObject({ width: '430px', height: '190px' });
      expect(spacer({ outerMargin: false })).toMatchObject({ width: '390px', height: '140px' });
    });

    it('counts every row of the grid, also rows without items', () => {
      expect(spacer({}, { rows: 20 }).height).toBe('1010px');
    });

    it('extends only the axes the grid scrolls along', () => {
      expect(spacer({ gridType: 'scrollVertical' })).toMatchObject({ width: '1px', height: '160px' });
      expect(spacer({ gridType: 'verticalFixed' })).toMatchObject({ width: '1px', height: '160px' });
      expect(spacer({ gridType: 'scrollHorizontal' })).toMatchObject({ width: '410px', height: '1px' });
      expect(spacer({ gridType: 'horizontalFixed' })).toMatchObject({ width: '410px', height: '1px' });
    });

    it('is hidden where there is no scrollable area to extend', () => {
      expect(spacer({ gridType: 'fit' })).toEqual({ display: 'none' });
      expect(spacer({ setGridSize: true })).toEqual({ display: 'none' });
      expect(spacer({}, { mobile: true })).toEqual({ display: 'none' });
    });

    it('starts from the right in RTL', () => {
      expect(spacer({ dirType: 'rtl' })).toMatchObject({ right: '0', left: 'auto' });
    });
  });

  describe('right-to-left without transform positioning', () => {
    function positions(dirType: string): { item: Record<string, string>; column: Record<string, string> } {
      const item: Record<string, string> = {};
      const gridster = {
        $options: signal({
          margin: 10,
          outerMargin: true,
          outerMarginLeft: 30,
          outerMarginRight: 20,
          outerMarginTop: null,
          dirType,
          useTransformPositioning: false
        }),
        gridRows: new Array(3),
        curColWidth: 100,
        curRowHeight: 50
      };
      const renderer = new GridsterRenderer(gridster as never);
      renderer.setCellPosition({ setStyle: (_el: unknown, name: string, value: string) => (item[name] = value) } as never, {} as never, 200, 50);
      return { item, column: renderer.getGridColumnStyle(2) };
    }

    it('places items and grid lines from the right edge, past the right outer margin', () => {
      const { item, column } = positions('rtl');

      expect(item).toEqual({ right: '220px', left: '', top: '60px' });
      expect(column).toMatchObject({ right: '220px' });
      expect(column['left']).toBeUndefined();
    });

    it('places them from the left edge in LTR', () => {
      const { item, column } = positions('ltr');

      expect(item).toEqual({ left: '230px', right: '', top: '60px' });
      expect(column).toMatchObject({ left: '230px' });
    });
  });

  describe('fixed row height', () => {
    function heights(ignoreMarginInRow: boolean, gridType = 'verticalFixed'): { desktop: string; mobile: string } {
      const result = { desktop: '', mobile: '' };
      for (const mobile of [false, true]) {
        const gridster = {
          $options: signal({
            gridType,
            margin: 20,
            fixedRowHeight: 20,
            fixedColWidth: 50,
            outerMargin: true,
            outerMarginTop: null,
            outerMarginLeft: null,
            keepFixedHeightInMobile: true,
            keepFixedWidthInMobile: false,
            ignoreMarginInRow,
            dirType: 'ltr',
            useTransformPositioning: true
          }),
          mobile,
          curColWidth: 70,
          curRowHeight: ignoreMarginInRow && gridType !== 'horizontalFixed' ? 20 : 40,
          curWidth: 1000
        };
        const renderer = new GridsterRenderer(gridster as never);
        const domRenderer = {
          setStyle: (_el: unknown, name: string, value: string) => name === 'height' && (result[mobile ? 'mobile' : 'desktop'] = value)
        };
        renderer.updateItem({} as never, { x: 0, y: 0, cols: 13, rows: 6 }, domRenderer as never);
      }
      return result;
    }

    it('keeps the same item height in mobile mode with ignoreMarginInRow (#977)', () => {
      expect(heights(true)).toEqual({ desktop: '100px', mobile: '100px' });
    });

    it('keeps the gap in the row height of grid types whose rows are not fixed', () => {
      expect(heights(true, 'horizontalFixed')).toEqual({ desktop: '220px', mobile: '220px' });
    });

    it('keeps the same item height in mobile mode without ignoreMarginInRow (#162)', () => {
      expect(heights(false)).toEqual({ desktop: '220px', mobile: '220px' });
    });
  });

  describe('mobile order (#924)', () => {
    function order(keepOrderInMobile: boolean, mobile: boolean, maxCols = 6): string | undefined {
      const styles: Record<string, string> = {};
      const gridster = {
        $options: signal({ keepOrderInMobile, maxCols, margin: 10, dirType: 'ltr', useTransformPositioning: true, outerMargin: false }),
        mobile,
        columns: 6,
        curColWidth: 100,
        curRowHeight: 100,
        curWidth: 600
      };
      const renderer = new GridsterRenderer(gridster as never);
      renderer.updateItem({} as never, { x: 2, y: 3, cols: 1, rows: 1 }, {
        setStyle: (_el: unknown, name: string, value: string) => (styles[name] = value)
      } as never);
      return styles['order'];
    }

    it('orders the stacked items row by row with keepOrderInMobile', () => {
      // from 1, after other content inside gridster
      expect(order(true, true)).toBe('21');
    });

    it('keeps a valid order with an unbounded maxCols', () => {
      expect(order(true, true, Infinity)).toBe('30003');
    });

    it('does not touch the order without it, and in the grid layout', () => {
      expect(order(false, true)).toBeUndefined();
      expect(order(true, false)).toBeUndefined();
    });

    it('removes only the order it set, when the grid leaves mobile mode', () => {
      const styles: Record<string, string> = {};
      const gridster = {
        $options: signal({ keepOrderInMobile: true, maxCols: 6, margin: 10, dirType: 'ltr', useTransformPositioning: true, outerMargin: false }),
        mobile: true,
        columns: 6,
        curColWidth: 100,
        curRowHeight: 100,
        curWidth: 600
      };
      const renderer = new GridsterRenderer(gridster as never);
      const dom = { setStyle: (_el: unknown, name: string, value: string) => (styles[name] = value) };
      const el = {} as never;
      renderer.updateItem(el, { x: 2, y: 3, cols: 1, rows: 1 }, dom as never);
      gridster.mobile = false;
      renderer.updateItem(el, { x: 2, y: 3, cols: 1, rows: 1 }, dom as never);

      expect(styles['order']).toBe('');
    });
  });
});
