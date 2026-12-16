import { test } from '@playwright/test';
import { check, fixedGrid, item, items, overlaps, setup } from './helpers';

test('resize from the south-east handle (#994, push resize rows fix)', async ({ page }) => {
  await setup(page, fixedGrid({ pushResizeItems: true }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 1, y: 0, cols: 1, rows: 2 }
  ]);
  const it = await item(page, 1);
  await page.mouse.move(it.rect.right - 3, it.rect.bottom - 3);
  await page.mouse.down();
  await page.mouse.move(it.rect.right + 107, it.rect.bottom + 107, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  const a = after.find(i => i.id === 1)!;
  check('resize grows by one column and row', a.cols === 2 && a.rows === 2, a);
  check(
    'resize leaves no overlap',
    !overlaps(after).length,
    after.map(i => [i.id, i.x, i.y, i.cols, i.rows])
  );
});

test('#784: an item touching the bottom edge does not keep shrinking while the pointer rests', async ({ page }) => {
  for (const outerMargin of [true, false]) {
    await setup(
      page,
      fixedGrid({
        outerMargin,
        fixedColWidth: 10,
        fixedRowHeight: 10,
        margin: 0,
        minCols: 60,
        maxCols: 60,
        minRows: 40,
        maxRows: 40,
        displayGrid: 'none'
      }),
      [{ id: 1, x: 0, y: 25, cols: 20, rows: 15 }],
      '',
      { height: '300px' }
    );
    await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.scrollTop = 10000));
    await page.waitForTimeout(200);
    const it = await item(page, 1);
    const hx = it.rect.left + it.rect.width / 2,
      hy = it.rect.bottom - 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx, hy - 30, { steps: 6 });
    await page.waitForTimeout(100);
    const a = await item(page, 1);
    await page.waitForTimeout(1000);
    const b = await item(page, 1);
    await page.mouse.up();
    check((outerMargin ? '' : 'no outer margin: ') + 'resting the pointer keeps the size', a.rows === b.rows && b.rows >= 11, {
      first: a.rows,
      later: b.rows
    });
  }
});

// #818: resizing an item to the left over a column of items pushes them down in their order
test('resizing over a column of items keeps their order (#818)', async ({ page }) => {
  await setup(page, fixedGrid({ minRows: 6, maxRows: 6 }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 3, x: 1, y: 0, cols: 2, rows: 2 }
  ]);
  const it = await item(page, 3);
  // the west handle
  const hx = it.rect.left + 3;
  const hy = it.rect.top + it.rect.height / 2;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx - 110, hy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const list = (await items(page)).sort((a, b) => a.id - b.id);
  check('the resized item covers the column', list[2].x === 0 && list[2].cols === 3, list[2]);
  check(
    'the first item stays above the second',
    list[0].y < list[1].y,
    list.map(i => [i.id, i.x, i.y])
  );
  check('no overlap', !overlaps(list).length, overlaps(list));
});

test('#507: a resize pushes items in a grid that turns dragging off', async ({ page }) => {
  await setup(page, fixedGrid({ draggable: { enabled: false } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 1, y: 0, cols: 1, rows: 1 },
    { id: 3, x: 0, y: 1, cols: 1, rows: 1 }
  ]);
  const it = await item(page, 1);
  await page.mouse.move(it.rect.right - 3, it.rect.bottom - 3);
  await page.mouse.down();
  await page.mouse.move(it.rect.right + 110, it.rect.bottom + 110, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  const a = after.find(i => i.id === 1)!;
  check('the item grows into the others', a.cols === 2 && a.rows === 2, a);
  check(
    'the others are pushed, with no overlap',
    !overlaps(after).length,
    after.map(i => [i.id, i.x, i.y, i.cols, i.rows])
  );
});
