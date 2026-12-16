import { Page, test } from '@playwright/test';
import { check, fixedGrid, grid, item, press, setup } from './helpers';

test('auto-scroll while dragging reaches the very top again (#1028)', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ gridType: 'scrollVertical', minCols: 6, maxCols: 6, minRows: 30, maxRows: 30, displayGrid: 'none' }),
    [
      { id: 1, x: 0, y: 1, cols: 1, rows: 1 },
      { id: 2, x: 3, y: 29, cols: 1, rows: 1 }
    ],
    '',
    { height: '600px' }
  );
  const g = await grid(page);
  const p = await press(page, 1);
  await page.mouse.move(p.x + 5, g.rect.bottom - 3, { steps: 15 });
  await page.waitForTimeout(1200);
  const down = (await grid(page)).scrollTop;
  await page.mouse.move(p.x + 5, g.rect.top + 3, { steps: 15 });
  await page.waitForTimeout(3500);
  const up = (await grid(page)).scrollTop;
  await page.mouse.up();
  await page.waitForTimeout(300);
  // resizing to the bottom edge scrolls too
  const it = await item(page, 1);
  await page.mouse.move(it.rect.right - 3, it.rect.bottom - 3);
  await page.mouse.down();
  await page.mouse.move(it.rect.right - 3, g.rect.bottom - 2, { steps: 15 });
  await page.waitForTimeout(1200);
  const resized = (await grid(page)).scrollTop;
  await page.mouse.up();
  await page.waitForTimeout(300);
  check('resize at the bottom edge scrolls down', resized > 100, resized);
  check('drag at the bottom edge scrolls down', down > 100, down);
  check('drag at the top edge scrolls back to exactly 0', up === 0, up);
});

test('#735: scrolling the grid or the page during a drag or resize keeps the item under the pointer', async ({ page }) => {
  const opts = fixedGrid({ gridType: 'scrollVertical', minCols: 6, maxCols: 6, minRows: 30, maxRows: 30, displayGrid: 'none' });
  const dash = [
    { id: 1, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 2, x: 3, y: 29, cols: 1, rows: 1 }
  ];
  await setup(page, opts, dash, '', { height: '600px' });
  const p = await press(page, 1);
  await page.mouse.move(p.x + 3, p.y + 3, { steps: 3 });
  const held = await item(page, 1);
  await page.mouse.wheel(0, 330);
  await page.waitForTimeout(600);
  const g = await grid(page);
  const it = await item(page, 1);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const dropped = await item(page, 1);
  check('the grid scrolled', g.scrollTop > 200, g.scrollTop);
  check('the item stays under the pointer without moving the mouse', Math.abs(it.rect.top - held.rect.top) <= 2, {
    held: held.rect.top,
    after: it.rect.top
  });
  // the item moved by the scrolled distance: 3px past row 1, plus the scroll
  check('it drops in the row under the pointer', dropped.y === Math.round((g.curRowHeight + 3 + g.scrollTop) / g.curRowHeight), {
    y: dropped.y,
    scrollTop: g.scrollTop,
    rowHeight: g.curRowHeight
  });

  // the page scrolls, not the grid
  await setup(page, opts, dash, '', { height: '600px' });
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('gridster')!.style.maxHeight = '';
    document.body.style.minHeight = '6000px';
  });
  await page.waitForTimeout(400);
  const p2 = await press(page, 1);
  await page.mouse.move(p2.x + 3, p2.y + 3, { steps: 3 });
  const held2 = await item(page, 1);
  const scroller = await page.evaluate(() => {
    const s = document.scrollingElement!;
    s.scrollTop += 220;
    return s.scrollTop;
  });
  await page.waitForTimeout(500);
  const it2 = await item(page, 1);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const dropped2 = await item(page, 1);
  check('page scroll: the item stays under the pointer', Math.abs(it2.rect.top - held2.rect.top) <= 2, {
    scroller,
    held: held2.rect.top,
    after: it2.rect.top
  });
  const rowHeight2 = (await grid(page)).curRowHeight;
  check('page scroll: it drops in the row under the pointer', dropped2.y === Math.round((rowHeight2 + 3 + scroller) / rowHeight2), {
    y: dropped2.y,
    scroller,
    rowHeight2
  });
  await page.evaluate(() => {
    document.body.style.minHeight = '';
    document.scrollingElement!.scrollTop = 0;
  });

  // resizing while the grid scrolls
  await setup(page, opts, dash, '', { height: '600px' });
  const r1 = await item(page, 1);
  await page.mouse.move(r1.rect.left + 50, r1.rect.bottom - 2);
  await page.mouse.down();
  await page.mouse.move(r1.rect.left + 50, r1.rect.bottom + 5, { steps: 3 });
  await page.mouse.wheel(0, 220);
  await page.waitForTimeout(600);
  const r2 = await item(page, 1);
  await page.mouse.up();
  await page.waitForTimeout(300);
  // the bottom edge was dragged 5px down: it stays there, under the pointer, while the grid scrolls
  check('resize: the bottom edge stays at the pointer', Math.abs(r2.rect.bottom - (r1.rect.bottom + 5)) <= 3, {
    want: r1.rect.bottom + 5,
    bottom: r2.rect.bottom
  });
});

test('holding an item at the bottom edge of a grid whose content ends there still grows the grid', async ({ page }) => {
  // resizing at the edge does not grow the grid on master either: not covered here
  for (const mode of ['drag']) {
    await setup(
      page,
      fixedGrid({ gridType: 'verticalFixed', minCols: 6, maxCols: 6, minRows: 4, maxRows: 100, displayGrid: 'none' }),
      [
        { id: 1, x: 0, y: 6, cols: 1, rows: 1 },
        { id: 2, x: 3, y: 0, cols: 1, rows: 1 }
      ],
      '',
      { height: '600px' }
    );
    await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.scrollTop = 10000));
    await page.waitForTimeout(200);
    const g = await grid(page);
    const before = await item(page, 1);
    if (mode === 'drag') {
      const p = await press(page, 1);
      await page.mouse.move(p.x, g.rect.bottom - 4, { steps: 10 });
    } else {
      await page.mouse.move(before.rect.left + 50, before.rect.bottom - 2);
      await page.mouse.down();
      await page.mouse.move(before.rect.left + 50, g.rect.bottom - 4, { steps: 10 });
    }
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await item(page, 1);
    const grown = mode === 'drag' ? after.y - before.y : after.rows - before.rows;
    check(mode + ' held at the bottom edge grows the grid', grown >= 3 && (await grid(page)).rows > g.rows, {
      grown,
      rows: [g.rows, (await grid(page)).rows]
    });
  }
});

// #919: a grid that sets its own size does not scroll, so an item held near its edge stays under the pointer
test('an item held near the edge of a grid that sets its own size does not fly away (#919)', async ({ page }) => {
  for (const edge of ['bottom', 'right']) {
    await setup(page, fixedGrid({ setGridSize: true, minRows: 4, maxRows: 100, minCols: 6, maxCols: 100, displayGrid: 'none' }), [
      { id: 1, x: 1, y: 1, cols: 1, rows: 1 },
      { id: 2, x: 4, y: 0, cols: 1, rows: 1 }
    ]);
    const g = await grid(page);
    const p = await press(page, 1);
    const to = edge === 'bottom' ? { x: p.x, y: g.rect.bottom - 5 } : { x: g.rect.right - 5, y: p.y };
    await page.mouse.move(to.x, to.y, { steps: 15 });
    await page.waitForTimeout(200);
    const held = await item(page, 1);
    await page.waitForTimeout(1500);
    const later = await item(page, 1);
    await page.mouse.up();
    await page.waitForTimeout(300);
    check(
      `${edge}: the item stays under the still pointer`,
      Math.abs(later.rect.top - held.rect.top) <= 1 && Math.abs(later.rect.left - held.rect.left) <= 1,
      {
        held: held.rect,
        later: later.rect
      }
    );
  }
});

/** the scroll offsets of the demo's section, which scrolls the page's content, and of the page */
type Scrolls = Awaited<ReturnType<typeof scrolls>>;
const scrolls = (page: Page) =>
  page.evaluate(() => {
    const section = document.querySelector('gridster')!.closest('app-root > :not(mat-nav-list)') as HTMLElement;
    const r = section.getBoundingClientRect();
    return { section: section.scrollTop, page: document.scrollingElement!.scrollTop, bottom: r.bottom, viewport: window.innerHeight };
  });

// #498, #495, #756: a grid that does not scroll itself, in a container or a page that does
test('dragging or resizing at the edge of the page or of a container of the grid scrolls it', async ({ page }) => {
  const prepare = async (where: 'container' | 'page' | 'fixed' | 'off') => {
    await setup(
      page,
      fixedGrid({
        gridType: 'verticalFixed',
        setGridSize: true,
        minRows: 20,
        maxRows: 20,
        displayGrid: 'none',
        scrollContainers: where !== 'off'
      }),
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 3, y: 19, cols: 1, rows: 1 }
      ]
    );
    if (where === 'page') {
      // the page scrolls instead of the demo's section, smoothly when a script scrolls it
      await page.addStyleTag({
        content:
          'html { scroll-behavior: smooth } html, body, app-root { height: auto !important; overflow: visible !important } app-root > * { overflow: visible !important }'
      });
      await page.waitForTimeout(300);
    }
    if (where === 'fixed') {
      // the grid is in a fixed panel over a long page: scrolling the page does not move it
      await page.addStyleTag({
        content:
          'body { height: 5000px !important; overflow: visible !important } html { overflow: auto !important } app-root { position: fixed !important; inset: 0 } app-root > * { overflow: hidden !important }'
      });
      await page.waitForTimeout(300);
    }
    const before = await scrolls(page);
    return { before, edge: Math.min(before.bottom, before.viewport) - 4 };
  };
  const scrolledBy = (where: string, a: Scrolls, b: Scrolls) => (where === 'page' ? b.page - a.page : b.section - a.section);

  for (const where of ['container', 'page', 'fixed', 'off'] as const) {
    const { before, edge } = await prepare(where);
    const p = await press(page, 1);
    await page.mouse.move(p.x + 5, edge, { steps: 15 });
    await page.waitForTimeout(1500);
    const held = await scrolls(page);
    const dragged = await item(page, 1);
    await page.mouse.up();
    await page.waitForTimeout(300);
    if (where === 'fixed') {
      // the page could scroll: the grid in its fixed panel stops it
      const pageScrolls = await page.evaluate(() => document.scrollingElement!.scrollHeight > document.scrollingElement!.clientHeight + 1000);
      check('fixed: the page behind the panel is long', pageScrolls, pageScrolls);
    }
    if (where === 'off' || where === 'fixed') {
      check(`${where}: nothing scrolls`, held.section === before.section && held.page === before.page, { before, held });
      continue;
    }
    check(`${where}: a drag held at the bottom edge scrolls`, scrolledBy(where, before, held) > 300, { before, held });
    // the item stays under the pointer: the scroll moved it down the grid
    check(`${where}: the dragged item follows the pointer`, dragged.rect.top <= edge && dragged.rect.bottom + 110 >= edge && dragged.y > 3, {
      edge,
      rect: dragged.rect,
      y: dragged.y
    });

    // a resize from the bottom right corner to the bottom edge
    const again = await prepare(where);
    const it = await item(page, 1);
    await page.mouse.move(it.rect.right - 3, it.rect.bottom - 3);
    await page.mouse.down();
    await page.mouse.move(it.rect.right - 3, again.edge, { steps: 15 });
    await page.waitForTimeout(1000);
    const resizing = await scrolls(page);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const resized = await item(page, 1);
    check(
      `${where}: a resize held at the bottom edge scrolls and grows the item`,
      scrolledBy(where, again.before, resizing) > 200 && resized.rows > 10,
      {
        rows: resized.rows,
        before: again.before,
        resizing
      }
    );
  }
});
