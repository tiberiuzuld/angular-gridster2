import { test } from '@playwright/test';
import { check, DashboardItem, fixedGrid, grid, item, items, Options, press, setup } from './helpers';

test('display grid rows end with the last column (#990, #897) and stop at the limits (#700)', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ gridType: 'fixed', fixedColWidth: 50, fixedRowHeight: 50, minCols: 4, maxCols: 4, minRows: 3, maxRows: 3, outerMarginRight: 40 }),
    [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]
  );
  const lines = await page.evaluate(() => {
    const box = e => e.getBoundingClientRect();
    const cols = [...document.querySelectorAll('gridster .gridster-column')].map(box);
    const rows = [...document.querySelectorAll('gridster .gridster-row')].map(box);
    return {
      cols: cols.length,
      rows: rows.length,
      rowRight: rows[0] && rows[0].right,
      lastColRight: cols.length && cols[cols.length - 1].right,
      colBottom: cols[0] && cols[0].bottom,
      lastRowBottom: rows.length && rows[rows.length - 1].bottom
    };
  });
  check('grid lines stop at maxCols and maxRows', lines.cols === 4 && lines.rows === 3, lines);
  check('rows end with the last column', Math.abs(lines.rowRight - lines.lastColRight) < 1, lines);
  check('columns end with the last row', Math.abs(lines.colBottom - lines.lastRowBottom) < 1, lines);
});

test('grid that sets its own size: outer margin off (#989), custom outer margins, no relayout loop with a border (#678)', async ({ page }) => {
  await setup(page, fixedGrid({ setGridSize: true, outerMargin: false, minCols: 2, maxCols: 2, minRows: 2, maxRows: 2 }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 }
  ]);
  let g = await grid(page);
  check('size without outer margin is cells less one margin', g.offsetWidth === 210 && g.offsetHeight === 210, [g.offsetWidth, g.offsetHeight]);

  await setup(
    page,
    fixedGrid({
      setGridSize: true,
      minCols: 2,
      maxCols: 2,
      minRows: 2,
      maxRows: 2,
      outerMarginLeft: 30,
      outerMarginRight: 5,
      outerMarginTop: 0,
      outerMarginBottom: 40
    }),
    [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]
  );
  const count = () =>
    page.evaluate(async () => {
      const c = ng.getComponent(document.querySelector<HTMLElement>('gridster')!);
      let n = 0;
      const orig = c.onResize;
      c.onResize = () => (n++, orig());
      const widths: number[] = [];
      for (let i = 0; i < 15; i++) {
        await new Promise(res => setTimeout(res, 100));
        widths.push(c.el.offsetWidth);
      }
      c.onResize = orig;
      return { n, widths: [...new Set(widths)] };
    });
  g = await grid(page);
  let c = await count();
  check('size with custom outer margins', g.offsetWidth === 245 && g.offsetHeight === 250, [g.offsetWidth, g.offsetHeight]);
  check('custom outer margins do not relayout again and again', c.n === 0 && c.widths.length === 1, c);

  for (const gridType of ['fixed', 'verticalFixed', 'fit', 'scrollVertical']) {
    await setup(page, fixedGrid({ gridType, setGridSize: true, minRows: 3, maxRows: 3 }), [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]);
    await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.style.border = '3px solid red'));
    await page.evaluate(() => ng.getComponent(document.querySelector<HTMLElement>('gridster')!).api.resize());
    await page.waitForTimeout(300);
    c = await count();
    check(`bordered ${gridType} grid settles`, c.n === 0 && c.widths.length === 1, c);
  }
});

test('the grid follows its element size without a window resize (#594, #575) and not mid-drag or collapsed', async ({ page }) => {
  await setup(page, fixedGrid({ gridType: 'fit', minCols: 6, maxCols: 6, minRows: 4, maxRows: 4 }), [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]);
  const before = await grid(page);
  await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.style.display = 'none'));
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('gridster')!;
    el.style.maxWidth = '600px';
    el.style.display = '';
  });
  await page.waitForTimeout(400);
  const shown = await grid(page);
  check('lays out for the new size after being hidden', shown.curWidth === 600 && Math.abs(shown.curColWidth - (600 - 10) / 6) < 0.01, {
    before: before.curWidth,
    after: shown.curWidth,
    col: shown.curColWidth
  });

  const p = await press(page, 1);
  await page.mouse.move(p.x + 30, p.y + 5, { steps: 4 });
  await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.style.maxWidth = '480px'));
  await page.waitForTimeout(400);
  const mid = await grid(page);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const end = await grid(page);
  check('no relayout in the middle of a drag', mid.curWidth === 600, mid.curWidth);
  check('relayout once the drag has ended', end.curWidth === 480, end.curWidth);

  // a collapsed container: the grid keeps only its own padding
  await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.style.maxHeight = '0px'));
  await page.waitForTimeout(400);
  const collapsed = await grid(page);
  const it = await item(page, 1);
  check('a grid collapsed to no height keeps its layout', collapsed.curRowHeight === end.curRowHeight && it.rect.height > 0, {
    row: [end.curRowHeight, collapsed.curRowHeight],
    h: it.rect.height
  });
});

test('item size inside its limits when loaded (#284)', async ({ page }) => {
  await setup(page, fixedGrid({ minItemCols: 2, maxItemRows: 3 }), [
    // new ids: the demo tracks items by id, and only a newly added item is checked against its limits
    { id: 101, x: 0, y: 0, cols: 1, rows: 4 },
    { id: 102, x: 3, y: 0, cols: 2, rows: 2, minItemCols: 1 }
  ]);
  const list = await items(page);
  const a = list.find(i => i.id === 101)!;
  const b = list.find(i => i.id === 102)!;
  check('saved size brought inside the limits', a.cols === 2 && a.rows === 3 && a.rect.width > 150, a);
  check('valid size left alone', b.cols === 2 && b.rows === 2, b);
});

test('the scrollable area ends one outer margin after the last row and column (#721, #696, #491, #547, #515)', async ({ page }) => {
  const extent = () =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('gridster')!;
      const c = ng.getComponent(el);
      const o = c.$options();
      const outer = v => (o.outerMargin ? (v ?? o.margin) : 0);
      return {
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        wantHeight: Math.max(el.clientHeight, Math.round(outer(o.outerMarginTop) + c.rows * c.curRowHeight - o.margin + outer(o.outerMarginBottom))),
        wantWidth: Math.max(el.clientWidth, Math.round(outer(o.outerMarginLeft) + c.columns * c.curColWidth - o.margin + outer(o.outerMarginRight))),
        rows: c.rows,
        columns: c.columns
      };
    });
  const near = (a, b) => Math.abs(a - b) <= 1;
  const cases: [string, string, Options][] = [
    ['scrollVertical', 'y', {}],
    ['verticalFixed', 'y', { fixedRowHeight: 100 }],
    ['fixed', 'xy', { minCols: 20, maxCols: 20 }],
    ['scrollHorizontal', 'x', { minCols: 20, maxCols: 20, minRows: 3, maxRows: 3 }],
    ['horizontalFixed', 'x', { minCols: 20, maxCols: 20, minRows: 3, maxRows: 3, fixedColWidth: 100 }]
  ];
  for (const [gridType, axes, extra] of cases) {
    for (const useTransformPositioning of [true, false]) {
      const variants: [string, DashboardItem[] | null, Options][] = [
        ['item in the last row and column', null, {}],
        ['minRows past the items (#515)', [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }], {}],
        ['addEmptyRowsCount', [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }], { addEmptyRowsCount: 3 }]
      ];
      for (const [what, dashboard, rowsExtra] of variants) {
        const opts = fixedGrid({
          gridType,
          displayGrid: 'none',
          minCols: 6,
          maxCols: 6,
          minRows: 12,
          maxRows: 40,
          outerMarginRight: 30,
          outerMarginBottom: 25,
          useTransformPositioning,
          ...extra,
          ...rowsExtra
        });
        if (axes === 'x') Object.assign(opts, { minRows: 3, maxRows: 3 });
        const cols = opts.minCols as number;
        const rows = opts.minRows as number;
        const items = dashboard ?? [{ id: 1, x: cols - 1, y: rows - 1, cols: 1, rows: 1 }];
        await setup(page, opts, items, '', { height: '500px', width: '700px' });
        const e = await extent();
        const label = gridType + (useTransformPositioning ? '' : ' (left/top)') + ': ' + what;
        if (axes.includes('y')) check(label + ': scroll height', near(e.scrollHeight, e.wantHeight), e);
        if (axes.includes('x')) check(label + ': scroll width', near(e.scrollWidth, e.wantWidth), e);
      }
    }
  }
  // RTL: the scrollable area extends to the left
  for (const useTransformPositioning of [true, false]) {
    await setup(
      page,
      fixedGrid({
        gridType: 'fixed',
        displayGrid: 'none',
        minCols: 20,
        maxCols: 20,
        minRows: 12,
        maxRows: 40,
        outerMarginLeft: 30,
        outerMarginBottom: 25,
        useTransformPositioning,
        dirType: 'rtl'
      }),
      [{ id: 1, x: 19, y: 11, cols: 1, rows: 1 }],
      'rtl',
      { height: '500px', width: '700px' }
    );
    const e = await extent();
    const far = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('gridster')!;
      el.scrollLeft = -el.scrollWidth;
      const g = el.getBoundingClientRect();
      const it = document.querySelector('gridster-item')!.getBoundingClientRect();
      return { gap: Math.round(it.left - g.left - el.clientLeft), dir: getComputedStyle(el).direction };
    });
    const label = 'rtl fixed' + (useTransformPositioning ? '' : ' (left/top)');
    check(label + ': scroll width', near(e.scrollWidth, e.wantWidth), e);
    check(label + ': scrolled to the far left, the last column ends one outer margin from the edge', far.gap === 30, far);
  }
  // a fit grid gets no scrollbar
  await setup(page, fixedGrid({ gridType: 'fit', outerMarginRight: 30, outerMarginBottom: 25 }), null, '', { height: '500px', width: '700px' });
  const f = await extent();
  check('fit grid does not scroll', f.scrollHeight === f.clientHeight && f.scrollWidth === f.clientWidth, f);
});

test('#924: keepOrderInMobile stacks the items row by row, at their own height', async ({ page }) => {
  const dash = [
    { id: 1, x: 2, y: 2, cols: 1, rows: 1 },
    { id: 2, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 3, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 4, x: 3, y: 0, cols: 1, rows: 2 }
  ];
  for (const keepOrderInMobile of [false, true]) {
    await setup(page, fixedGrid({ gridType: 'fit', mobileBreakpoint: 5000, keepOrderInMobile }), dash, '', { height: '300px' });
    const list = (await items(page)).sort((a, b) => a.rect.top - b.rect.top);
    const order = list.map(i => i.id).join(',');
    if (keepOrderInMobile) {
      check('with keepOrderInMobile the items stack row by row', order === '2,4,3,1', order);
      check(
        'the items keep their height in a short grid',
        list.every(i => i.rect.height > 100),
        list.map(i => i.rect.height)
      );
    } else {
      check('without it the items stack in DOM order', order === '1,2,3,4', order);
    }
  }
});

test('#669, #899: a grid whose layout shows and hides its own scrollbar settles', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox in the test image only has overlay scrollbars, which take no width');
  await setup(page, fixedGrid({ gridType: 'scrollVertical', minCols: 6, maxCols: 6, minRows: 8, maxRows: 100, displayGrid: 'none' }), [
    { id: 1, x: 0, y: 0, cols: 2, rows: 2 }
  ]);
  /** the inner width of the grid and the width it is laid out for, every 40ms for a second; after a layout if asked */
  const watch = (layout: boolean) =>
    page.evaluate(async layout => {
      const el = document.querySelector('gridster') as HTMLElement;
      if (layout) {
        ng.getComponent(el).calculateLayout();
      }
      const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      const seen: string[] = [];
      for (let i = 0; i < 25; i++) {
        seen.push(el.clientWidth + '/' + ng.getComponent(el).curWidth);
        await wait(40);
      }
      return seen;
    }, layout);
  // at some of these window widths, the 8 rows laid out for the width without a scrollbar are just too high
  // for the grid, and laid out for the width with it, they fit
  const unstable: string[] = [];
  // the widths where the grid keeps the space of the scrollbar, which its content does not need there
  const kept: number[] = [];
  // the page is as wide as the window
  for (let width = 988; width <= 1024; width += 2) {
    await page.setViewportSize({ width, height: 1300 });
    const settled = (await watch(false)).slice(10);
    if (new Set(settled).size > 1) {
      unstable.push(width + ': ' + settled.join(','));
    }
    const gutter = await page.evaluate(() => getComputedStyle(document.querySelector('gridster') as HTMLElement).scrollbarGutter);
    if (gutter === 'stable') {
      kept.push(width);
    }
  }
  check('the grid settles at every window width', unstable.length === 0, unstable);
  check('the grid keeps the space of the scrollbar where it would come and go', kept.length, kept);
  // a layout for a change of the items, once the grid has settled, does not start it again
  await page.setViewportSize({ width: kept[0] ?? 1004, height: 1300 });
  await watch(false);
  const after = await watch(true);
  check('a new layout keeps the grid where it settled', new Set(after).size === 1, after);
});

test('#851: a grid that fits keeps its rows at minRowHeight and scrolls, with its columns as wide as the room beside the scrollbar', async ({
  page
}) => {
  const items = [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 5, y: 11, cols: 1, rows: 1 }
  ];
  const fit = (extra: Options): Options => ({
    gridType: 'fit',
    minCols: 6,
    maxCols: 6,
    minRows: 12,
    maxRows: 12,
    margin: 10,
    outerMargin: true,
    ...extra
  });

  await setup(page, fit({}), items);
  let g = await grid(page);
  check('without the option all the rows are in the grid, however low', g.scrollHeight <= g.clientHeight + 1 && g.curRowHeight < 150, g);

  await setup(page, fit({ minRowHeight: 150 }), items);
  g = await grid(page);
  check('with it a row is as high as told, with its gap', Math.abs(g.curRowHeight - 160) < 0.5, g.curRowHeight);
  check('the grid scrolls over all its rows and the margin after the last', Math.abs(g.scrollHeight - (12 * 160 + 10)) < 2, g.scrollHeight);
  const scrollbar = g.offsetWidth - g.clientWidth;
  check('the columns share the width beside the scrollbar', Math.abs(g.curColWidth * 6 + 10 - g.clientWidth) < 1.5, {
    col: g.curColWidth,
    client: g.clientWidth,
    scrollbar
  });
  const first = await item(page, 1);
  check('an item is as high as a row without the gap', Math.abs(first.rect.height - 150) < 1, first.rect);
  const horizontal = await page.evaluate(() => {
    const el = document.querySelector('gridster')!;
    return el.scrollWidth - el.clientWidth;
  });
  check('and the grid does not scroll sideways', horizontal <= 0, horizontal);

  // rows that are a little lower than told: the grid scrolls by a few pixels, less than a scrollbar is wide
  await setup(page, fit({}), items);
  const free = await grid(page);
  await setup(page, fit({ minRowHeight: free.curRowHeight - 10 + 1 }), items);
  const tight = await grid(page);
  check(
    'a grid that scrolls by a few pixels has its scrollbar',
    tight.scrollHeight - tight.clientHeight > 0 && tight.scrollHeight - tight.clientHeight < 15,
    {
      scroll: tight.scrollHeight,
      client: tight.clientHeight
    }
  );
  check('and its columns end before it', Math.abs(tight.curColWidth * 6 + 10 - tight.clientWidth) < 1.5, {
    col: tight.curColWidth,
    client: tight.clientWidth
  });

  await setup(page, fit({ minRowHeight: 150 }), items);
  // the last item is reached by scrolling
  await page.evaluate(() => (document.querySelector('gridster')!.scrollTop = 100000));
  const last = await item(page, 2);
  check('the last row is inside the grid after a scroll to the end', last.rect.bottom <= g.rect.bottom + 1 && last.rect.top >= g.rect.top, {
    last: last.rect,
    grid: g.rect
  });
});
