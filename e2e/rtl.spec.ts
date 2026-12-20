import { test } from '@playwright/test';
import { check, fixedGrid, grid, item, press, setup } from './helpers';

test('dragging in RTL, with both positioning modes', async ({ page }) => {
  for (const useTransformPositioning of [true, false]) {
    await setup(
      page,
      fixedGrid({ dirType: 'rtl', useTransformPositioning, outerMarginRight: 20 }),
      [
        { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 4, y: 3, cols: 1, rows: 1 }
      ],
      'rtl'
    );
    const g = await grid(page);
    const before = await item(page, 1);
    const mode = useTransformPositioning ? 'transform' : 'left/top';
    check(
      mode + ': item x 0 sits one outer margin from the right edge',
      // the vertical scrollbar is on the left in RTL
      Math.abs(g.rect.right - g.border[1] - 20 - before.rect.right) <= 1,
      { item: before.rect.right, grid: g.rect.right }
    );
    const p = await press(page, 1);
    await page.mouse.move(p.x - 220, p.y + 110, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await item(page, 1);
    check(mode + ': drag two cells to the left and one down', after.x === 2 && after.y === 1, { x: after.x, y: after.y });
    check(
      mode + ': item is drawn where its cell is',
      Math.abs(before.rect.left - 220 - after.rect.left) <= 1 && Math.abs(before.rect.top + 110 - after.rect.top) <= 1,
      { before: before.rect, after: after.rect }
    );
  }
});

test('dragging in an RTL grid that is wider than its viewport', async ({ page }) => {
  for (const useTransformPositioning of [true, false]) {
    await setup(
      page,
      fixedGrid({ dirType: 'rtl', useTransformPositioning, minCols: 20, maxCols: 20, displayGrid: 'none' }),
      [
        { id: 1, x: 1, y: 0, cols: 1, rows: 1 },
        { id: 2, x: 15, y: 3, cols: 1, rows: 1 }
      ],
      'rtl',
      { width: '700px', height: '600px' }
    );
    const mode = useTransformPositioning ? 'transform' : 'left/top';
    const before = await item(page, 1);
    const p = await press(page, 1);
    await page.mouse.move(p.x + 3, p.y + 3, { steps: 3 });
    await page.waitForTimeout(100);
    const start = await item(page, 1);
    check(mode + ': item stays under the pointer when the drag starts', Math.abs(start.rect.left - before.rect.left - 3) <= 1, {
      before: before.rect.left,
      start: start.rect.left
    });
    await page.mouse.move(p.x - 107, p.y + 3, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await item(page, 1);
    check(mode + ': drag one cell to the left', after.x === 2 && after.y === 0, { x: after.x, y: after.y });
  }
});

test('auto-scroll while dragging toward the far end of an RTL grid', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ dirType: 'rtl', minCols: 20, maxCols: 20, displayGrid: 'none' }),
    [
      { id: 1, x: 1, y: 0, cols: 1, rows: 1 },
      { id: 2, x: 15, y: 3, cols: 1, rows: 1 }
    ],
    'rtl',
    { width: '700px', height: '600px' }
  );
  const g = await grid(page);
  const p = await press(page, 1);
  await page.mouse.move(g.rect.left + 3, p.y, { steps: 15 });
  await page.waitForTimeout(1500);
  const s1 = await page.evaluate(() => document.querySelector<HTMLElement>('gridster')!.scrollLeft);
  await page.mouse.move(g.rect.right - 3, p.y, { steps: 15 });
  await page.waitForTimeout(3000);
  const s2 = await page.evaluate(() => document.querySelector<HTMLElement>('gridster')!.scrollLeft);
  await page.mouse.up();
  await page.waitForTimeout(300);
  check('drag at the left edge scrolls toward the far end', s1 < -100, s1);
  check('drag at the right edge scrolls back to the start', s2 === 0, s2);
});

test('resizing toward the far end of an RTL grid that auto-scrolls', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ dirType: 'rtl', minCols: 20, maxCols: 20, displayGrid: 'none', resizable: { enabled: true } }),
    [
      { id: 1, x: 3, y: 0, cols: 1, rows: 1 },
      { id: 2, x: 15, y: 3, cols: 1, rows: 1 }
    ],
    'rtl',
    { width: '700px', height: '600px' }
  );
  const g = await grid(page);
  const h = await page.evaluate(() => {
    const it = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 1)!;
    const handle = [...it.querySelectorAll('.gridster-item-resizable-handler')]
      .filter(e => getComputedStyle(e).display !== 'none' && /handle-[ew]$/.test(e.className))
      .map(e => ({ c: e.className, r: e.getBoundingClientRect() }))
      .sort((a, b) => a.r.left - b.r.left)[0];
    return { c: handle.c, x: handle.r.left + handle.r.width / 2, y: handle.r.top + handle.r.height / 2, right: it.getBoundingClientRect().right };
  });
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(g.rect.left + 3, h.y, { steps: 15 });
  await page.waitForTimeout(800);
  const width = async () =>
    page.evaluate(() => {
      const it = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 1)!;
      return {
        w: Math.round(it.getBoundingClientRect().width),
        right: it.getBoundingClientRect().right,
        sl: document.querySelector<HTMLElement>('gridster')!.scrollLeft
      };
    });
  const held = await width();
  await page.mouse.move(g.rect.left + 4, h.y);
  await page.waitForTimeout(50);
  const moved = await width();
  await page.mouse.up();
  check('the grid scrolled toward the far end', held.sl < -50, held);
  check(
    'a small pointer move after auto-scroll keeps the size, growing only with the scroll',
    Math.abs(moved.w - held.w - (held.sl - moved.sl)) <= 20,
    { held, moved }
  );
});

test('RTL empty cell column counted from the right (#909)', async ({ page }) => {
  await page.goto('', { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector<HTMLElement>('gridster')!);
    window.__calls = [];
    host.options = {
      ...host.options,
      dirType: 'rtl',
      gridType: 'fixed',
      fixedColWidth: 100,
      fixedRowHeight: 100,
      minCols: 6,
      maxCols: 6,
      minRows: 4,
      maxRows: 4,
      margin: 10,
      outerMargin: true,
      outerMarginLeft: 50,
      outerMarginRight: 20,
      mobileBreakpoint: 0,
      enableEmptyCellClick: true,
      emptyCellClickCallback: (e: MouseEvent, it: object) => window.__calls.push({ name: 'emptyCellClickCallback', item: { ...it } }),
      api: undefined
    };
    host.dashboard = [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }];
    ng.applyChanges(host);
  });
  await page.waitForTimeout(700);
  const g = await grid(page);
  const it = await item(page, 1);
  // the cell left of item 1 (x 0, at the right edge) is column 1
  await page.mouse.click(it.rect.left - 60, it.rect.top + 30);
  await page.waitForTimeout(200);
  const k = await page.evaluate(() => window.__calls);
  check(
    'item x 0 is at the right edge',
    // the vertical scrollbar is on the left in RTL
    Math.abs(it.rect.right - (g.rect.right - g.border[1] - 20)) <= 1,
    { item: it.rect.right, grid: g.rect.right }
  );
  check('click left of the first item gives column 1', k[0] && k[0].item.x === 1 && k[0].item.y === 0, k);
});
