import { test } from '@playwright/test';
import { check, fixedGrid, grid, setup } from './helpers';

test('empty cell: scrollbar (#894), default item near the edge (#912), minimum size drag (#417)', async ({ page }) => {
  const base = fixedGrid({
    enableEmptyCellClick: true,
    enableEmptyCellDrag: true,
    enableEmptyCellContextMenu: false,
    enableEmptyCellDrop: false,
    __record: ['emptyCellClickCallback', 'emptyCellDragCallback'],
    draggable: { enabled: false },
    resizable: { enabled: false }
  });
  const cell = (g, x, y) => ({
    x: g.rect.left + g.border[3] + g.padding[3] + x * g.curColWidth + 30,
    y: g.rect.top + g.border[0] + g.padding[0] + y * g.curRowHeight + 30 - g.scrollTop
  });
  const calls = () => page.evaluate(() => window.__calls);

  await setup(page, { ...base, enableEmptyCellDrag: false, defaultItemCols: 2, defaultItemRows: 2 }, [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]);
  let g = await grid(page);
  let c = cell(g, 5, 3);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(200);
  let k = await calls();
  const click = k.find(x => x.name === 'emptyCellClickCallback');
  check(
    'click in the last cell gives a default item moved back to fit',
    click && click.item.x === 4 && click.item.y === 2 && click.item.cols === 2,
    k
  );

  await setup(page, { ...base, minItemCols: 2, minItemRows: 2, defaultItemCols: 1, defaultItemRows: 1 }, [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]);
  g = await grid(page);
  c = cell(g, 1, 1);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 2 * g.curColWidth, c.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  k = await calls();
  const drag = k.find(x => x.name === 'emptyCellDragCallback');
  check(
    'horizontal drag with a minimum size of 2x2',
    drag && drag.item.x === 1 && drag.item.y === 1 && drag.item.cols === 3 && drag.item.rows === 2,
    k
  );

  // as in the report: verticalFixed, default maxCols, so the column under the scrollbar is a valid one
  await setup(
    page,
    { ...base, gridType: 'verticalFixed', fixedRowHeight: 150, maxCols: 100, minRows: 30, maxRows: 100, displayGrid: 'none' },
    [
      { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
      { id: 2, x: 3, y: 29, cols: 1, rows: 1 }
    ],
    '',
    { height: '600px' }
  );
  g = await grid(page);
  const scrollbar = g.offsetWidth - g.clientWidth - g.border[1] - g.border[3];
  if (scrollbar <= 0) {
    check('scrollbar check (skipped: this browser shows no layout scrollbar)', true, scrollbar);
  } else {
    const x = g.rect.right - g.border[1] - scrollbar / 2;
    // drag the thumb down
    await page.mouse.move(x, g.rect.top + 30);
    await page.mouse.down();
    await page.mouse.move(x, g.rect.top + 200, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    k = await calls();
    check('pressing on the scrollbar does not create an item', !k.length, { scrollbar, calls: k });
  }
});

test('#1047: the free cells under the mouse are shown, not under an item, a touch or a drag', async ({ page }) => {
  await setup(page, fixedGrid({ enableEmptyCellHover: true, useTransformPositioning: false }), [{ id: 1, x: 0, y: 0, cols: 1, rows: 1 }]);
  const hover = page.locator('gridster .gridster-empty-cell-hover');
  const g = await grid(page);
  const cell = (x: number, y: number) => ({ x: g.rect.left + 10 + x * 110 + 50, y: g.rect.top + 10 + y * 110 + 50 });
  let p = cell(2, 1);
  await page.mouse.move(p.x, p.y);
  check('a free cell is shown', await hover.isVisible());
  const box = (await hover.boundingBox())!;
  check(
    'on the cell under the mouse',
    Math.abs(box.x - (g.rect.left + 10 + 220)) < 2 && Math.abs(box.y - (g.rect.top + 10 + 110)) < 2 && Math.abs(box.width - 100) < 2,
    box
  );
  p = cell(0, 0);
  await page.mouse.move(p.x, p.y);
  check('not over an item', !(await hover.isVisible()));
  await page.mouse.down();
  await page.mouse.move(p.x + 230, p.y + 10, { steps: 8 });
  check('not during a drag', !(await hover.isVisible()));
  await page.mouse.up();
  await page.waitForTimeout(300);
  p = cell(3, 3);
  await page.mouse.move(p.x, p.y);
  check('back with the next move', await hover.isVisible());
  await page.mouse.move(g.rect.right + 50, g.rect.bottom + 50);
  check('gone when the mouse leaves', !(await hover.isVisible()));
});
