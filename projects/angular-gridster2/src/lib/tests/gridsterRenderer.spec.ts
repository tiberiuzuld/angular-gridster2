import { signal } from '@angular/core';

import { GridsterRenderer } from '../gridsterRenderer';

describe('gridsterRenderer service', () => {
  it('keeps display grid rows inside the usable width without outer margin', () => {
    const gridster: any = {
      $options: signal({
        margin: 20,
        outerMargin: false,
        useTransformPositioning: true
      }),
      gridColumns: new Array(24),
      curColWidth: 25,
      curRowHeight: 61
    };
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

    it('uses outerMarginRight when only the right outer margin is set', () => {
      expect(render({ outerMarginRight: 30 })['margin-right']).toBe('30px');
    });

    it('falls back to margin when only the bottom outer margin is set', () => {
      expect(render({ outerMarginBottom: 40 })['margin-right']).toBe('10px');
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
});
