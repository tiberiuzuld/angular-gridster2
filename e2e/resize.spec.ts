import { test } from '@playwright/test';
import { check, fixedGrid, grid, item, items, overlaps, setup, announced, settled } from './helpers';

for (const newPush of [false, true]) {
  test(`resize from the south-east handle (#994, push resize rows fix)${newPush ? ', with newPush' : ''}`, async ({ page }) => {
    await setup(page, fixedGrid({ newPush, pushResizeItems: true }), [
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
}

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

test('#886: an item is resized and put back with the keyboard, and a screen reader is told', async ({ page }) => {
  await setup(page, fixedGrid({ resizable: { enabled: true, keyboard: true } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 1, y: 0, cols: 1, rows: 1 }
  ]);
  const el = page.locator('gridster-item').first();
  check('the item can be reached with Tab', (await el.getAttribute('tabindex')) === '0', await el.getAttribute('tabindex'));
  await el.focus();
  await page.keyboard.press('Shift+Space');
  check('Shift and Space start a resize', (await grid(page)).dragInProgress && (await el.getAttribute('class'))!.includes('gridster-item-resizing'));
  const started = await announced(page, text => text.startsWith('Resizing'));
  check('the start is announced', started.startsWith('Resizing, 1 column by 1 row'), started);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  let it = await item(page, 1);
  check('the arrows resize it by a cell', it.cols === 2 && it.rows === 2, it);
  check('the item is shown at its new size', Math.abs(it.rect.width - 210) < 2 && Math.abs(it.rect.height - 210) < 2, it.rect);
  check('the item in the way is pushed', !overlaps(await items(page)).length, await items(page));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  it = await item(page, 1);
  check('Enter keeps the size', !(await grid(page)).dragInProgress && it.cols === 2 && it.rows === 2, it);
  const ended = await announced(page, text => text.startsWith('Resized'));
  check('the end is announced', ended === 'Resized to 2 columns by 2 rows.', ended);

  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  it = await item(page, 1);
  check('Escape puts it back', it.cols === 2 && it.rows === 2 && !(await grid(page)).dragInProgress, it);
});

test('#404: a resize blocked by an item stops against it, in a grid of small cells', async ({ page }) => {
  const small = fixedGrid({
    fixedColWidth: 10,
    fixedRowHeight: 10,
    margin: 0,
    minCols: 60,
    maxCols: 60,
    minRows: 40,
    maxRows: 40,
    pushItems: false,
    displayGrid: 'none'
  });
  await setup(page, small, [
    { id: 1, x: 10, y: 0, cols: 5, rows: 5 },
    { id: 2, x: 30, y: 0, cols: 5, rows: 20 },
    { id: 3, x: 0, y: 0, cols: 3, rows: 20 }
  ]);
  // the east edge, in one move of the pointer well into item 2
  let it = await item(page, 1);
  await page.mouse.move(it.rect.right - 2, it.rect.top + 25);
  await page.mouse.down();
  await page.mouse.move(it.rect.right + 230, it.rect.top + 25);
  await page.waitForTimeout(100);
  it = await item(page, 1);
  check('the east edge goes up to the other item', it.x === 10 && it.cols === 20, it);
  check('and the element has that size', Math.abs(it.rect.width - 200) < 1, it.rect);
  await page.mouse.up();
  await page.waitForTimeout(400);
  it = await item(page, 1);
  check('and stays there', it.x === 10 && it.cols === 20, it);

  // the west edge, well into item 3
  await page.mouse.move(it.rect.left + 2, it.rect.top + 25);
  await page.mouse.down();
  await page.mouse.move(it.rect.left - 90, it.rect.top + 25);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  it = after.find(i => i.id === 1)!;
  check('the west edge goes up to the other item', it.x === 3 && it.cols === 27, it);
  check('and the element is there', Math.abs(it.rect.width - 270) < 1, it.rect);
  check('with no overlap', !overlaps(after).length, overlaps(after));
});

for (const newPush of [false, true]) {
  test(`#726: with resizeNeighbours the item beside a resized one takes the room it leaves, and gives it back${newPush ? ', with newPush' : ''}`, async ({
    page
  }) => {
    await setup(
      page,
      fixedGrid({
        newPush,
        pushItems: false,
        pushResizeItems: true,
        resizeNeighbours: true,
        resizable: { enabled: true, delayStart: 0, handles: { s: false, e: true, n: false, w: true, se: false, ne: false, sw: false, nw: false } }
      }),
      [
        { id: 1, x: 0, y: 0, cols: 3, rows: 2 },
        { id: 2, x: 3, y: 0, cols: 3, rows: 2 }
      ]
    );
    const sizes = async () =>
      (await items(page))
        .slice()
        .sort((a, b) => a.id - b.id)
        .map(i => `${i.id}:${i.x} ${i.cols}`)
        .join(' | ');
    const g = await grid(page);
    const one = await item(page, 1);
    const edge = { x: one.rect.right - 3, y: one.rect.top + one.rect.height / 2 };

    // the right edge of the first item, a column and a half to the left
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x - 1.5 * g.curColWidth, edge.y, { steps: 12 });
    await page.waitForTimeout(100);
    check('during the resize the item beside it has the columns it left', (await sizes()) === '1:0 2 | 2:2 4', await sizes());
    // it moves to its new size with a transition
    await settled(page);
    const shown = await item(page, 2);
    const first = await item(page, 1);
    check(
      'and is drawn up to the cells of the resized item',
      Math.abs(shown.rect.left - (one.rect.left + 2 * g.curColWidth)) < 2 && first.rect.right <= shown.rect.left + 1,
      {
        first: first.rect,
        shown: shown.rect
      }
    );

    // and on to the right, past where it started
    await page.mouse.move(edge.x + g.curColWidth, edge.y, { steps: 12 });
    await page.waitForTimeout(100);
    check('moved back past its start, the edge makes the item beside it smaller', (await sizes()) === '1:0 4 | 2:4 2', await sizes());
    await page.mouse.up();
    await settled(page);
    check('the drop keeps both', (await sizes()) === '1:0 4 | 2:4 2', await sizes());
    check('with no overlap', !overlaps(await items(page)).length, overlaps(await items(page)));
  });
}

for (const { name, start, by, size } of [
  { name: 'into the last column', start: { x: 1, y: 0 }, by: { x: 2, y: 0 }, size: '3x1' },
  { name: 'into the last row', start: { x: 0, y: 1 }, by: { x: 0, y: 1 }, size: '1x2' },
  { name: 'taller in the last column', start: { x: 3, y: 0 }, by: { x: 0, y: 1 }, size: '1x2' },
  { name: 'taller in the last column, with the pointer past the edge', start: { x: 3, y: 0 }, by: { x: 0.5, y: 1 }, size: '1x2' }
]) {
  test(`#1048: an item is resized ${name}`, async ({ page }) => {
    await setup(page, fixedGrid({ minCols: 4, maxCols: 4, minRows: 3, maxRows: 3 }), [{ id: 1, ...start, cols: 1, rows: 1 }]);
    const { rect } = await item(page, 1);
    const x = rect.right - 3,
      y = rect.bottom - 3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by.x * 110, y + by.y * 110, { steps: 10 });
    await page.mouse.up();
    await settled(page);
    const after = await item(page, 1);
    check(`the item is ${size}`, `${after.cols}x${after.rows}` === size, after);
  });
}
