import { test } from '@playwright/test';
import { check, fixedGrid, grid, items, overlaps, setup } from './helpers';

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

test('pushItemsOnDrop: a new item dragged over the grid pushes the items there, which go back when it leaves and stay on a drop', async ({
  page
}) => {
  const options = fixedGrid({
    enableEmptyCellDrop: true,
    pushItemsOnDrop: true,
    pushItems: true,
    __record: ['emptyCellDropCallback'],
    draggable: { enabled: true }
  });
  const start = [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 2, y: 0, cols: 1, rows: 1 },
    { id: 3, x: 0, y: 1, cols: 1, rows: 1 }
  ];
  await setup(page, options, start);
  const g = await grid(page);
  const at = (x: number, y: number) => ({
    x: g.rect.left + g.border[3] + g.padding[3] + x * g.curColWidth + 30,
    y: g.rect.top + g.border[0] + g.padding[0] + y * g.curRowHeight + 30
  });
  /** a drag from another place on the page: the events the browser sends the grid */
  const send = (type: string, p: { x: number; y: number }, related = false) =>
    page.evaluate(
      ({ type, p, related }) => {
        const el = document.querySelector('gridster')!;
        const target = type === 'dragend' ? document.body : el;
        target.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, relatedTarget: related ? document.body : null })
        );
      },
      { type, p, related }
    );
  const places = async () =>
    (await items(page))
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(i => `${i.id}:${i.x},${i.y}`)
      .join(' ');
  const preview = () =>
    page.evaluate(() => {
      const el = document.querySelector('gridster-preview')!;
      const r = el.getBoundingClientRect();
      return { shown: getComputedStyle(el).display !== 'none', left: r.left, top: r.top };
    });
  const before = await places();

  // in over a free cell, then onto item 1
  await send('dragover', at(4, 0));
  await page.waitForTimeout(100);
  check('nothing moves over a free cell', (await places()) === before, await places());
  await send('dragover', at(1, 0));
  await page.waitForTimeout(200);
  let now = await places();
  check('the item under the new one is pushed away', !now.includes('1:0,0') && !overlaps(await items(page)).length, now);
  let p = await preview();
  const cell = at(1, 0);
  check('the preview shows the cell of the new item', p.shown && Math.abs(p.left - (cell.x - 30)) < 12 && Math.abs(p.top - (cell.y - 30)) < 12, {
    p,
    cell
  });

  // out of the grid
  await send('dragleave', { x: g.rect.left - 50, y: g.rect.top - 50 }, true);
  await page.waitForTimeout(200);
  check('the items go back when the new item leaves', (await places()) === before, await places());
  p = await preview();
  check('and the preview goes', !p.shown, p);
  check('no drag is left in progress', !(await page.evaluate(() => ng.getComponent(document.querySelector('gridster')!).dragInProgress)), '');

  // back in, and the drag is cancelled
  await send('dragover', at(1, 0));
  await page.waitForTimeout(100);
  await send('dragend', at(1, 0));
  await page.waitForTimeout(200);
  check('the items go back when the drag is cancelled', (await places()) === before, await places());

  // back in, and dropped
  await send('dragover', at(4, 0));
  await send('dragover', at(1, 0));
  await page.waitForTimeout(100);
  await send('drop', at(1, 0));
  await page.waitForTimeout(300);
  const calls = await page.evaluate(() => window.__calls);
  const drop = calls.find(c => c.name === 'emptyCellDropCallback');
  check(
    'the drop gives the place of the new item',
    !!drop && drop.item.x === 1 && drop.item.y === 0 && drop.item.cols === 1 && drop.item.rows === 1,
    calls
  );
  now = await places();
  const after = await items(page);
  check('the pushed items stay where they were pushed', !now.includes('1:0,0') && !overlaps(after).length, now);
  check('and keep off the cell of the new item', !after.some(i => i.x <= 1 && i.x + i.cols > 1 && i.y === 0), now);
  check(
    'no drag is left in progress after the drop',
    !(await page.evaluate(() => ng.getComponent(document.querySelector('gridster')!).dragInProgress)),
    ''
  );

  // an item that cannot be pushed: no place over it
  await setup(page, options, [{ id: 1, x: 0, y: 0, cols: 2, rows: 1, dragEnabled: false }]);
  await page.evaluate(() => (window.__calls = []));
  await send('dragover', at(0, 0));
  await page.waitForTimeout(100);
  check('no preview over an item that cannot be pushed', !(await preview()).shown, await preview());
  await send('drop', at(0, 0));
  await page.waitForTimeout(200);
  check('and no drop there', !(await page.evaluate(() => window.__calls)).length, await page.evaluate(() => window.__calls));
});
