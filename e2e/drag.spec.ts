import { test } from '@playwright/test';
import { check, fixedGrid, grid, item, items, overlaps, press, Rect, setup, settled, announced } from './helpers';

test('basic drag, and a second drag in the opposite direction (#997 resets the last pointer position)', async ({ page }) => {
  await setup(page, fixedGrid(), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 4, y: 2, cols: 1, rows: 1 }
  ]);
  let p = await press(page, 1);
  await page.mouse.move(p.x + 220, p.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  let it = await item(page, 1);
  check('drag right by two cells', it.x === 2 && it.y === 0, it);
  p = await press(page, 1);
  await page.mouse.move(p.x - 110, p.y + 110, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  it = await item(page, 1);
  check('second drag goes left and down', it.x === 1 && it.y === 1, it);
  const g = await grid(page);
  check('drag ended cleanly', !g.dragInProgress && !(await items(page)).some(i => i.moving), g.dragInProgress);
});

test('pushing during a drag keeps items apart (#1046)', async ({ page }) => {
  await setup(page, fixedGrid(), [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 2, y: 0, cols: 2, rows: 1 },
    { id: 3, x: 4, y: 0, cols: 2, rows: 1 },
    { id: 4, x: 0, y: 1, cols: 2, rows: 1 },
    { id: 5, x: 2, y: 1, cols: 2, rows: 1 }
  ]);
  const p = await press(page, 4);
  for (const [dx, dy] of [
    [110, 0],
    [220, -110],
    [330, -110],
    [110, -110],
    [0, 0]
  ]) {
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
    await page.waitForTimeout(80);
    const mid = await items(page);
    if (overlaps(mid).length) {
      check('no overlap while pushing', false, { at: [dx, dy], overlaps: overlaps(mid) });
      await page.mouse.up();
      return;
    }
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  check('no overlap while pushing', true);
  check('no overlap after the drop', !overlaps(after).length, overlaps(after));
  check(
    'all items inside the grid',
    after.every(i => i.x >= 0 && i.y >= 0 && i.x + i.cols <= 6 && i.y + i.rows <= 4),
    after.map(i => [i.id, i.x, i.y])
  );
});

test('a fast drag far past the edge leaves the item inside the grid (#854)', async ({ page }) => {
  await setup(page, fixedGrid({ enableBoundaryControl: true }), [{ id: 1, x: 2, y: 1, cols: 1, rows: 1 }]);
  const g = await grid(page);
  await press(page, 1);
  await page.mouse.move(1395, 1295, { steps: 1 });
  await page.waitForTimeout(150);
  const mid = await item(page, 1);
  const inside = (rect: Rect) =>
    rect.left >= g.rect.left - 1 && rect.top >= g.rect.top - 1 && rect.right <= g.rect.right + 1 && rect.bottom <= g.rect.bottom + 1;
  check('item stays inside the grid during one fast move past the corner', inside(mid.rect), { item: mid.rect, grid: g.rect });
  await page.mouse.up();
  await page.waitForTimeout(400);
  let it = await item(page, 1);
  check('dropped in the last cell', it.x === 5 && it.y === 3, it);
  await press(page, 1);
  await page.mouse.move(2, 2, { steps: 1 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  it = await item(page, 1);
  check('dropped in the first cell after a fast move past the opposite corner', it.x === 0 && it.y === 0, it);

  // a scrolling grid can still auto-scroll down with boundary control on
  await setup(
    page,
    fixedGrid({ enableBoundaryControl: true, gridType: 'scrollVertical', minRows: 30, maxRows: 30, displayGrid: 'none' }),
    [
      { id: 1, x: 0, y: 1, cols: 1, rows: 1 },
      { id: 2, x: 3, y: 29, cols: 1, rows: 1 }
    ],
    '',
    { height: '600px' }
  );
  const g2 = await grid(page);
  const p = await press(page, 1);
  await page.mouse.move(p.x, g2.rect.bottom - 3, { steps: 15 });
  await page.waitForTimeout(1200);
  const scrolled = (await grid(page)).scrollTop;
  await page.mouse.up();
  check('auto-scroll still works with boundary control', scrolled > 100, scrolled);
});

test('a moving item stays below the layer above (#613)', async ({ page }) => {
  await setup(page, fixedGrid({ allowMultiLayer: true, defaultLayerIndex: 1, baseLayerIndex: 1, maxLayerIndex: 2 }), [
    { id: 1, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 1 },
    { id: 2, x: 1, y: 1, cols: 2, rows: 2, layerIndex: 2 }
  ]);
  const p = await press(page, 1);
  await page.mouse.move(p.x + 20, p.y + 5, { steps: 4 });
  await page.waitForTimeout(100);
  const list = await items(page);
  const a = list.find(i => i.id === 1)!,
    b = list.find(i => i.id === 2)!;
  const top = await page.evaluate(
    ([x, y]) => ng.getComponent(document.elementFromPoint(x, y)!.closest('gridster-item')).item().id,
    [b.rect.left + 20, b.rect.top + 20]
  );
  await page.mouse.up();
  check('moving layer-1 item has a lower z-index than the layer-2 item', +a.zIndex < +b.zIndex, [a.zIndex, b.zIndex]);
  check('the layer-2 item stays on top where they overlap', top === 2, top);
});

test('delayed drag start on selected text does not leave the item stuck (#421)', async ({ page }) => {
  await setup(page, fixedGrid({ draggable: { enabled: true, delayStart: 300, ignoreContent: false } }), [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1, label: 'Some text to select in this item' },
    { id: 2, x: 4, y: 3, cols: 1, rows: 1 }
  ]);
  const it = await item(page, 1);
  await page.evaluate(() => {
    const label = document.querySelector<HTMLElement>('gridster-item .wb-item-label')!;
    const range = document.createRange();
    range.selectNodeContents(label);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  const label = await page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('gridster-item .wb-item-label')!.getBoundingClientRect();
    return { x: b.left + 8, y: b.top + b.height / 2 };
  });
  await page.mouse.move(label.x, label.y);
  await page.mouse.down();
  await page.waitForTimeout(450);
  await page.mouse.move(label.x + 120, label.y + 110, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const g = await grid(page);
  const after = await item(page, 1);
  check('drag ends after the mouse is released', !g.dragInProgress && !after.moving, { dragInProgress: g.dragInProgress, moving: after.moving });
  check('item moved with the pointer', after.x === 1 && after.y === 1, { before: [it.x, it.y], after: [after.x, after.y] });
});

test('#941: with pushDirections north/south only, a stacked item moves up past its neighbour without reordering the others', async ({ page }) => {
  const dash = [0, 1, 2, 3, 4].map(y => ({ id: y + 1, x: 0, y, cols: 2, rows: 1 }));
  await setup(page, fixedGrid({ minRows: 5, maxRows: 5, pushDirections: { north: true, south: true, east: false, west: false } }), dash);
  const p = await press(page, 4);
  let reordered: { step: number; rows: number[][] } | null = null;
  for (let step = 1; step <= 11; step++) {
    await page.mouse.move(p.x, p.y - step * 10, { steps: 2 });
    await page.waitForTimeout(40);
    const mid = await items(page);
    const y = (id: number) => mid.find(i => i.id === id)!.y;
    if (y(1) !== 0 || y(2) !== 1) reordered = reordered || { step, rows: mid.map(i => [i.id, i.y]) };
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = (await items(page))
    .sort((a, b) => a.id - b.id)
    .map(i => i.y)
    .join(',');
  check('the 1st and 2nd items stay in place during the drag', !reordered, reordered);
  check('the 4th and 3rd items swap', after === '0,1,3,2,4', after);
});

test('with newPush, an item dragged fast onto another one moves into the cells the dragged item left, as in a list', async ({ page }) => {
  // a column with pushDirections north/south only: the 1-row item at the top, a 3-row item at rows 2-4
  const options = fixedGrid({ newPush: true, minRows: 5, maxRows: 5, pushDirections: { north: true, south: true, east: false, west: false } });
  await setup(page, options, [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 0, y: 2, cols: 2, rows: 3 }
  ]);
  const p = await press(page, 1);
  // one move of the pointer, 4 rows down
  await page.mouse.move(p.x, p.y + 440, { steps: 1 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = (await items(page))
    .sort((a, b) => a.id - b.id)
    .map(i => i.y)
    .join(',');
  // the push before it stops the dragged item at row 1, above the other one (#404)
  check('the other item moves up and the dragged one takes the bottom row', after === '4,1', after);
});

test('#1012: an item taller than the visible grid can be dragged up', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ gridType: 'verticalFixed', minCols: 6, maxCols: 6, minRows: 20, maxRows: 20, displayGrid: 'none' }),
    [
      { id: 1, x: 0, y: 6, cols: 2, rows: 8 },
      { id: 2, x: 4, y: 19, cols: 1, rows: 1 }
    ],
    '',
    { height: '600px' }
  );
  // scroll so the item's top is visible
  await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.scrollTop = 500));
  await page.waitForTimeout(200);
  const p = await press(page, 1, 18, 18);
  await page.mouse.move(p.x, p.y - 2, { steps: 2 });
  await page.waitForTimeout(600);
  const still = await item(page, 1);
  check('holding an oversized item still does not move it', still.y === 6, { y: still.y, scrollTop: (await grid(page)).scrollTop });
  // one row up, the pointer still inside the grid
  await page.mouse.move(p.x, p.y - 110, { steps: 10 });
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const up = await item(page, 1);
  check('an oversized item dragged up one row moves up one row', up.y === 5, { y: up.y });
});

test('#979: the bottom-most item of a scrolled fixed grid moves up and shrinks gradually', async ({ page }) => {
  for (const outerMargin of [true, false]) {
    const label = outerMargin ? '' : 'no outer margin: ';
    await setup(
      page,
      fixedGrid({ outerMargin, minCols: 6, maxCols: 6, minRows: 10, maxRows: 100, displayGrid: 'none' }),
      [
        { id: 1, x: 0, y: 8, cols: 2, rows: 2 },
        { id: 2, x: 4, y: 0, cols: 1, rows: 1 }
      ],
      '',
      { height: '600px' }
    );
    await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.scrollTop = 10000));
    await page.waitForTimeout(200);
    const before = await item(page, 1);
    const p = await press(page, 1, 18, 18);
    await page.mouse.move(p.x, p.y - 110, { steps: 10 });
    await page.waitForTimeout(500);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const moved = await item(page, 1);
    check(label + 'dragging the bottom item up one row moves it up one row', moved.y === 7, { before: before.y, after: moved.y });
    // shrink it from its bottom edge by one row, then hold
    const it = await item(page, 1);
    const hx = it.rect.left + it.rect.width / 2,
      hy = it.rect.bottom - 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx, hy - 110, { steps: 10 });
    await page.waitForTimeout(800);
    const mid = await item(page, 1);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const shrunk = await item(page, 1);
    check(label + 'shrinking the bottom item by one row keeps one row', mid.rows === 1 && shrunk.rows === 1 && shrunk.y === 7, {
      mid: mid.rows,
      after: [shrunk.y, shrunk.rows]
    });
  }
});

test('#794: dragging up in a scrolled scrollVertical grid does not shrink the grid under the pointer', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ gridType: 'scrollVertical', minCols: 6, maxCols: 6, minRows: 4, maxRows: 100, displayGrid: 'none' }),
    [
      { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
      { id: 2, x: 2, y: 14, cols: 2, rows: 2 }
    ],
    '',
    { height: '600px' }
  );
  await page.evaluate(() => (document.querySelector<HTMLElement>('gridster')!.scrollTop = 10000));
  await page.waitForTimeout(200);
  const start = await grid(page);
  const p = await press(page, 2);
  await page.mouse.move(p.x, p.y - 60, { steps: 6 });
  await page.waitForTimeout(300);
  const g = await grid(page);
  const it = await item(page, 2);
  await page.mouse.move(p.x, p.y - 120, { steps: 6 });
  await page.waitForTimeout(300);
  const it2 = await item(page, 2);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const dropped = await item(page, 2);
  check('the grid keeps its scroll position during the drag', Math.abs(g.scrollTop - start.scrollTop) < 5, {
    start: start.scrollTop,
    during: g.scrollTop
  });
  check('the item follows the pointer', Math.abs(it2.rect.top - (p.y - 18 - 120)) < 5, { want: p.y - 138, got: it2.rect.top, first: it.rect.top });
  check('it drops one row up', dropped.y === 13, dropped.y);
});

// #882: a tall item dragged one row down over a short one swaps with it, without waiting for a full row of its height
for (const newPush of [false, true]) {
  test(`a tall item swaps with a short one as soon as both fit (#882)${newPush ? ', with newPush' : ''}`, async ({ page }) => {
    await setup(page, fixedGrid({ newPush, pushItems: false, swap: true }), [
      { id: 1, x: 0, y: 0, cols: 1, rows: 2 },
      { id: 2, x: 0, y: 2, cols: 1, rows: 1 }
    ]);
    const p = await press(page, 1);
    await page.mouse.move(p.x, p.y + 110, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const list = await items(page);
    const rows = list.sort((a, b) => a.id - b.id).map(i => i.y);
    check('the tall item is one row down and the short one above it', rows[0] === 1 && rows[1] === 0, rows);
    check('no overlap', !overlaps(list).length, overlaps(list));
  });
}

test('#615: an item whose geometry is in getters and setters drags, and the new place reaches the object behind them', async ({ page }) => {
  await setup(page, fixedGrid(), null, '', { height: '600px', width: '900px' });
  await page.evaluate(() => {
    class Geometry {
      readonly size = { x: 0, y: 0, cols: 1, rows: 1 };
      constructor(public id: number) {}
      get x(): number {
        return this.size.x;
      }
      set x(value: number) {
        this.size.x = value;
      }
      get y(): number {
        return this.size.y;
      }
      set y(value: number) {
        this.size.y = value;
      }
      get cols(): number {
        return this.size.cols;
      }
      set cols(value: number) {
        this.size.cols = value;
      }
      get rows(): number {
        return this.size.rows;
      }
      set rows(value: number) {
        this.size.rows = value;
      }
    }
    const geometry = new Geometry(1);
    geometry.size.cols = 2;
    (window as unknown as { geometry: Geometry }).geometry = geometry;
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    host.dashboard = [geometry];
    ng.applyChanges(host);
  });
  await page.waitForTimeout(500);
  const before = await item(page, 1);
  check('the item takes its size from the getters', before.cols === 2 && before.rect.width > 150, before);

  const p = await press(page, 1);
  await page.mouse.move(p.x + 225, p.y + 115, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);

  const size = await page.evaluate(() => (window as unknown as { geometry: { size: object } }).geometry.size);
  check('the new place is written through the setters', JSON.stringify(size) === JSON.stringify({ x: 2, y: 1, cols: 2, rows: 1 }), size);
});

test('#886: an item is grabbed, moved, dropped and put back with the keyboard, and a screen reader is told', async ({ page }) => {
  await setup(page, fixedGrid({ draggable: { enabled: true, keyboard: true } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 1, y: 0, cols: 1, rows: 1 }
  ]);
  const el = page.locator('gridster-item').first();
  check('the item can be reached with Tab', (await el.getAttribute('tabindex')) === '0', await el.getAttribute('tabindex'));
  await el.focus();
  await page.keyboard.press('Space');
  check('Space grabs it', (await item(page, 1)).moving && (await grid(page)).dragInProgress);
  const grabbed = await announced(page, text => text.startsWith('Grabbed'));
  check('the grab is announced', grabbed.startsWith('Grabbed at column 1, row 1'), grabbed);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  let it = await item(page, 1);
  const g = await grid(page);
  check('the arrows move it by a cell', it.x === 1 && it.y === 1, it);
  check('the item is shown in the cell', Math.abs(it.rect.left - g.rect.left - 120) < 2 && Math.abs(it.rect.top - g.rect.top - 120) < 2, it.rect);
  check('the item in the way is pushed', !overlaps(await items(page)).length, await items(page));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  it = await item(page, 1);
  check('Enter drops it', !it.moving && !(await grid(page)).dragInProgress && it.x === 1 && it.y === 1, it);
  const dropped = await announced(page, text => text.startsWith('Dropped'));
  check('the drop is announced', dropped === 'Dropped at column 2, row 2.', dropped);
  check('the item keeps the focus', await el.evaluate(e => e === document.activeElement));

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  it = await item(page, 1);
  check('Escape puts it back', it.x === 1 && it.y === 1 && !it.moving, it);
  const other = await item(page, 2);
  check('and the other item too', other.x === 1 && other.y === 0, other);
});

test('#831: Tab goes through the items in the order of the grid, also after a drop', async ({ page }) => {
  await setup(page, fixedGrid({ orderItemsInDom: true, draggable: { enabled: true, keyboard: true } }), [
    { id: 3, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 2, x: 2, y: 0, cols: 1, rows: 1 },
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 }
  ]);
  // the item the focus is in: the demo's items have buttons of their own, which Tab visits too
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement?.closest('gridster-item');
      return el ? (ng.getComponent(el).item().id as number) : undefined;
    });
  const tabs = async (): Promise<(number | undefined)[]> => {
    await page.locator('gridster-item').first().focus();
    const seen = [await focused()];
    for (let i = 0; i < 20 && seen.length < 3; i++) {
      await page.keyboard.press('Tab');
      const id = await focused();
      if (id !== seen[seen.length - 1]) {
        seen.push(id);
      }
    }
    return seen;
  };
  let seen = await tabs();
  check('Tab follows the rows of the grid', JSON.stringify(seen) === '[1,2,3]', seen);

  await page.locator('gridster-item').first().focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  check('the dropped item keeps the focus', (await focused()) === 1, await focused());
  seen = await tabs();
  check('and Tab follows the new place of the item', JSON.stringify(seen) === '[2,3,1]', seen);
});

for (const [name, extra] of [
  ['pushing', { pushItems: true, swap: false }],
  ['swapping', { pushItems: false, swap: true }]
] as const) {
  test(`#893: in a scrollVertical grid, item 1 goes below item 6 by ${name}`, async ({ page }) => {
    await setup(
      page,
      fixedGrid({ gridType: 'scrollVertical', minCols: 6, maxCols: 6, minRows: 1, maxRows: 100, displayGrid: 'none', ...extra }),
      [1, 2, 3, 4, 5, 6].map(id => ({ id, x: ((id - 1) % 3) * 2, y: Math.floor((id - 1) / 3) * 2, cols: 2, rows: 2 })),
      '',
      { height: '500px' }
    );
    const p = await press(page, 1);
    // down and right, to the free cells under item 6
    for (let k = 1; k <= 8; k++) {
      await page.mouse.move(p.x + k * 55, p.y + k * 55, { steps: 4 });
      await page.waitForTimeout(100);
    }
    await page.mouse.up();
    await page.waitForTimeout(500);
    const list = await items(page);
    const one = list.find(i => i.id === 1)!;
    const six = list.find(i => i.id === 6)!;
    check('item 1 is below item 6', one.y >= six.y + six.rows && one.x === 2, { one, six });
    check('no overlap', !overlaps(list).length, overlaps(list));
  });
}

test('#480: draggable.axis keeps a drag with the mouse to one axis', async ({ page }) => {
  await setup(page, fixedGrid({ draggable: { enabled: true, delayStart: 0, ignoreContent: false, axis: 'y' } }), [
    { id: 1, x: 1, y: 0, cols: 1, rows: 1 }
  ]);
  const p = await press(page, 1);
  await page.mouse.move(p.x + 230, p.y + 230, { steps: 10 });
  const during = await item(page, 1);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const dropped = await item(page, 1);
  check('the item follows the pointer only up and down', Math.abs(during.rect.left - (p.x - 18)) < 2 && during.rect.top > p.y + 150, {
    rect: during.rect,
    p
  });
  check('it drops two rows down in its own column', dropped.x === 1 && dropped.y === 2, dropped);
});

test('#404: a drag blocked by an item stops against it, in a grid of small cells', async ({ page }) => {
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
    { id: 1, x: 0, y: 0, cols: 10, rows: 10 },
    { id: 2, x: 30, y: 0, cols: 5, rows: 30 }
  ]);
  // one move of the pointer, well into the other item
  let p = await press(page, 1);
  await page.mouse.move(p.x + 330, p.y);
  await page.waitForTimeout(100);
  let it = await item(page, 1);
  check('the item goes up to the other one', it.x === 20 && it.y === 0, it);
  await page.mouse.move(p.x + 340, p.y);
  await page.mouse.up();
  await page.waitForTimeout(400);
  it = await item(page, 1);
  check('and is dropped there', it.x === 20 && it.y === 0, it);

  // on a diagonal it stops where the way there is taken
  await setup(page, small, [
    { id: 1, x: 0, y: 0, cols: 10, rows: 10 },
    { id: 2, x: 30, y: 0, cols: 5, rows: 30 }
  ]);
  p = await press(page, 1);
  await page.mouse.move(p.x + 300, p.y + 150);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  it = after.find(i => i.id === 1)!;
  check('a diagonal move stops on the way', it.x === 20 && it.y === 10, it);
  check('with no overlap', !overlaps(after).length, overlaps(after));
});

test('#930: with insertLine a line shows where the item is inserted, and the items move on the drop only', async ({ page }) => {
  await setup(page, fixedGrid({ pushItems: false, draggable: { enabled: true, delayStart: 0, ignoreContent: false, insertLine: true } }), [
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 0, y: 1, cols: 2, rows: 1 },
    { id: 3, x: 0, y: 2, cols: 2, rows: 1 }
  ]);
  const preview = () =>
    page.evaluate(() => {
      const el = document.querySelector('gridster-preview')!;
      const r = el.getBoundingClientRect();
      return {
        shown: getComputedStyle(el).display !== 'none',
        line: el.classList.contains('gridster-preview-line'),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } as Rect
      };
    });
  const first = await item(page, 1);
  const second = await item(page, 2);

  // item 3 up over the lower half of item 2
  let p = await press(page, 3);
  await page.mouse.move(p.x, p.y - 80, { steps: 8 });
  await page.waitForTimeout(100);
  let line = await preview();
  check('a line shows', line.shown && line.line && Math.abs(line.rect.height - 4) < 0.5, line);
  check(
    'in the gap under item 2, as wide as the item',
    line.rect.top > second.rect.bottom - 1 && line.rect.bottom < second.rect.bottom + 11 && Math.abs(line.rect.width - second.rect.width) < 1,
    { line, second: second.rect }
  );
  let mid = await items(page);
  check(
    'no item moves',
    mid.every(i => i.y === i.id - 1),
    mid.map(i => [i.id, i.y])
  );

  // on over its upper half, and on to item 1: the line goes above each
  await page.mouse.move(p.x, p.y - 150, { steps: 8 });
  await page.waitForTimeout(100);
  line = await preview();
  check('the line is in the gap above item 2', line.line && line.rect.bottom < second.rect.top + 1 && line.rect.top > first.rect.bottom - 1, {
    line,
    second: second.rect
  });
  await page.mouse.move(p.x, p.y - 235, { steps: 8 });
  await page.waitForTimeout(100);
  line = await preview();
  check('then above item 1', line.line && line.rect.bottom < first.rect.top + 1, { line, first: first.rect });
  mid = await items(page);
  check(
    'and still no item moves',
    mid.every(i => i.y === i.id - 1),
    mid.map(i => [i.id, i.y])
  );

  await page.mouse.up();
  await page.waitForTimeout(400);
  let after = await items(page);
  const rows = (list: typeof after) =>
    list
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(i => i.y)
      .join();
  check('the drop inserts it above item 1, and the others move down', rows(after) === '1,2,0', rows(after));
  check('with no overlap', !overlaps(after).length, overlaps(after));
  check('the line is gone', !(await preview()).shown, await preview());

  // over free cells it is a plain drag, with the preview of the cells
  p = await press(page, 3);
  await page.mouse.move(p.x + 330, p.y + 110, { steps: 8 });
  await page.waitForTimeout(100);
  line = await preview();
  check('free cells show the preview of the cells', line.shown && !line.line && line.rect.height > 50, line);
  await page.mouse.up();
  await page.waitForTimeout(400);
  after = await items(page);
  const third = after.find(i => i.id === 3)!;
  check('and take the item', third.x === 3 && third.y === 1, third);
});

test('#930: with insertLine an item dragged in from the side is inserted before or after the item, on a line between the columns', async ({
  page
}) => {
  await setup(page, fixedGrid({ pushItems: false, draggable: { enabled: true, delayStart: 0, ignoreContent: false, insertLine: true } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 2 },
    { id: 2, x: 1, y: 0, cols: 1, rows: 2 },
    { id: 3, x: 2, y: 0, cols: 1, rows: 2 }
  ]);
  const preview = () =>
    page.evaluate(() => {
      const el = document.querySelector('gridster-preview')!;
      const r = el.getBoundingClientRect();
      return {
        shown: getComputedStyle(el).display !== 'none',
        line: el.classList.contains('gridster-preview-line'),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } as Rect
      };
    });
  const first = await item(page, 1);
  const second = await item(page, 2);

  // item 3 to the left, over the right half of item 2, then over its left half
  const p = await press(page, 3, 18, 30);
  await page.mouse.move(p.x - 80, p.y, { steps: 8 });
  await page.waitForTimeout(100);
  let line = await preview();
  check(
    'a line as high as the item shows',
    line.shown && line.line && Math.abs(line.rect.width - 4) < 0.5 && Math.abs(line.rect.height - second.rect.height) < 1,
    line
  );
  check('in the gap after item 2', line.rect.left > second.rect.right - 1 && line.rect.right < second.rect.right + 11, { line, second: second.rect });
  await page.mouse.move(p.x - 150, p.y, { steps: 8 });
  await page.waitForTimeout(100);
  line = await preview();
  check('then in the gap before it', line.line && line.rect.right < second.rect.left + 1 && line.rect.left > first.rect.right - 1, {
    line,
    second: second.rect
  });
  const mid = await items(page);
  check(
    'no item moves',
    mid.every(i => i.x === i.id - 1),
    mid.map(i => [i.id, i.x])
  );
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await items(page);
  const columns = after
    .slice()
    .sort((a, b) => a.id - b.id)
    .map(i => i.x)
    .join();
  check('the drop inserts it before item 2, which moves to the end of the row', columns === '0,2,1', columns);
  check(
    'in the same row',
    after.every(i => i.y === 0),
    after.map(i => [i.id, i.y])
  );
  check('with no overlap', !overlaps(after).length, overlaps(after));
});

test('#710: the items of a group follow the one that is dragged, and stop with it where one of them has no room', async ({ page }) => {
  await setup(page, fixedGrid({ pushItems: true, draggable: { enabled: true, delayStart: 0, ignoreContent: false } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1, group: 'a' },
    { id: 2, x: 1, y: 1, cols: 1, rows: 1, group: 'a' },
    { id: 3, x: 0, y: 3, cols: 1, rows: 1 }
  ]);
  const places = async () =>
    (await items(page))
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(i => `${i.id}:${i.x},${i.y}`)
      .join(' ');
  const one = await item(page, 1);
  const two = await item(page, 2);
  const cellWidth = two.rect.left - one.rect.left;

  // two cells to the right, and a part of a cell more
  const p = await press(page, 1);
  await page.mouse.move(p.x + 2 * cellWidth + 30, p.y, { steps: 10 });
  await page.waitForTimeout(100);
  const mid1 = await item(page, 1);
  const mid2 = await item(page, 2);
  check(
    'during the drag the other item of the group is as far from its place as the dragged one',
    Math.abs(mid2.rect.left - two.rect.left - (mid1.rect.left - one.rect.left)) < 1.5,
    {
      one: mid1.rect.left - one.rect.left,
      two: mid2.rect.left - two.rect.left
    }
  );
  check('and it is under no transition', mid2.moving, mid2);
  check('the item that is not of the group stays', (await places()).includes('3:0,3'), await places());
  await page.mouse.up();
  await settled(page);
  check('the drop moves both by two cells', (await places()) === '1:2,0 2:3,1 3:0,3', await places());
  check('with no overlap', !overlaps(await items(page)).length, overlaps(await items(page)));

  // back to the left edge and past it: item 1 is the one at the edge
  const q = await press(page, 2);
  await page.mouse.move(q.x - 5 * cellWidth, q.y, { steps: 12 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await settled(page);
  check('the group stops where its first item is at the edge of the grid', (await places()) === '1:0,0 2:1,1 3:0,3', await places());
});

test('#763: the items of the focused layer are above the others, where a press reaches them', async ({ page }) => {
  const options = (focusedLayerIndex: number | null) =>
    fixedGrid({ allowMultiLayer: true, focusedLayerIndex, draggable: { enabled: true, delayStart: 0, ignoreContent: false } });
  const stack = [
    { id: 1, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 0 },
    { id: 2, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 1 },
    { id: 3, x: 0, y: 0, cols: 2, rows: 2, layerIndex: 2 }
  ];
  /** the item that is on top at the middle of the stack */
  const onTop = async () => {
    const it = await item(page, 1);
    return page.evaluate(([x, y]) => ng.getComponent(document.elementFromPoint(x, y)!.closest('gridster-item')!).item().id as number, [
      it.rect.left + it.rect.width / 2,
      it.rect.top + it.rect.height / 2
    ] as const);
  };
  await setup(page, options(null), stack);
  check('with no layer focused the highest layer is on top', (await onTop()) === 3, await onTop());
  for (const layer of [0, 1, 2]) {
    await setup(page, options(layer), stack);
    check(`layer ${layer} focused: its item is on top`, (await onTop()) === layer + 1, await onTop());
  }
  // the item under the two others is the one a drag takes
  await setup(page, options(0), stack);
  const p = await press(page, 1, 60, 60);
  await page.mouse.move(p.x + 320, p.y, { steps: 10 });
  await page.mouse.up();
  await settled(page);
  const after = await items(page);
  check(
    'a drag on the stack moves the item of the focused layer',
    after.find(i => i.id === 1)!.x > 0 && after.find(i => i.id === 2)!.x === 0 && after.find(i => i.id === 3)!.x === 0,
    after.map(i => [i.id, i.x])
  );
});

for (const newPush of [false, true]) {
  test(`#689: an item dragged onto several items changes places with all of them${newPush ? ', with newPush' : ''}`, async ({ page }) => {
    await setup(
      page,
      fixedGrid({ newPush, swap: true, swapMultiple: true, pushItems: false, draggable: { enabled: true, delayStart: 0, ignoreContent: false } }),
      [
        { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
        { id: 2, x: 0, y: 1, cols: 1, rows: 1 },
        { id: 3, x: 1, y: 1, cols: 1, rows: 1 },
        { id: 4, x: 3, y: 0, cols: 1, rows: 1 }
      ]
    );
    const places = async () =>
      (await items(page))
        .slice()
        .sort((a, b) => a.id - b.id)
        .map(i => `${i.id}:${i.x},${i.y}`)
        .join(' ');
    const g = await grid(page);
    const p = await press(page, 1);
    await page.mouse.move(p.x, p.y + g.curRowHeight, { steps: 10 });
    await page.waitForTimeout(100);
    check('during the drag both items are where the dragged one was, in their order', (await places()) === '1:0,1 2:0,0 3:1,0 4:3,0', await places());
    await page.mouse.up();
    await settled(page);
    check('and the drop keeps it', (await places()) === '1:0,1 2:0,0 3:1,0 4:3,0', await places());
    check('with no overlap', !overlaps(await items(page)).length, overlaps(await items(page)));

    // and back: one of the two is dragged up, onto the wide item, which cannot go where a narrow one was
    const q = await press(page, 1);
    await page.mouse.move(q.x, q.y - g.curRowHeight, { steps: 10 });
    await page.mouse.up();
    await settled(page);
    check('the wide item dragged back gives both their places back', (await places()) === '1:0,0 2:0,1 3:1,1 4:3,0', await places());
  });
}

test('#387: with dragGrowThreshold the grid adds a row before the dragged item takes cells in it', async ({ page }) => {
  const options = (dragGrowThreshold: number) =>
    fixedGrid({ minRows: 2, maxRows: 6, dragGrowThreshold, draggable: { enabled: true, delayStart: 0, ignoreContent: false } });
  const last = [{ id: 1, x: 0, y: 1, cols: 1, rows: 1 }];

  await setup(page, options(0.5), last);
  let p = await press(page, 1);
  await page.mouse.move(p.x, p.y + 30, { steps: 5 });
  await page.waitForTimeout(100);
  check('by default a third of a cell past the last row adds no row', (await grid(page)).rows === 2, (await grid(page)).rows);
  await page.mouse.up();

  await setup(page, options(0), last);
  p = await press(page, 1);
  await page.mouse.move(p.x, p.y + 30, { steps: 5 });
  await page.waitForTimeout(100);
  const during = await grid(page);
  check('with 0 the row is there as soon as the item is past the last one', during.rows === 3, during.rows);
  check('the item has the cells it had', (await item(page, 1)).y === 1, await item(page, 1));
  await page.mouse.up();
  await settled(page);
  check(
    'dropped there, the item stays in its row and the added row is gone',
    (await item(page, 1)).y === 1 && (await grid(page)).rows === 2,
    await grid(page)
  );
});

test('#432: with pushBackPartially a pushed item comes back cell by cell as the dragged item moves away', async ({ page }) => {
  await setup(
    page,
    fixedGrid({ pushBackPartially: true, minRows: 6, maxRows: 6, pushDirections: { north: false, east: false, south: true, west: false } }),
    [
      { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
      { id: 2, x: 1, y: 0, cols: 2, rows: 3 }
    ]
  );
  const g = await grid(page);
  const row = g.curRowHeight;
  const places = async () =>
    (await items(page))
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(i => `${i.id}:${i.x},${i.y}`)
      .join(' | ');
  const p = await press(page, 1);
  // onto the large item, and two rows down in it
  await page.mouse.move(p.x + g.curColWidth, p.y, { steps: 8 });
  await page.mouse.move(p.x + g.curColWidth, p.y + 2 * row, { steps: 12 });
  await page.waitForTimeout(100);
  check('the large item is pushed below the dragged one', (await places()) === '1:1,2 | 2:1,3', await places());
  // a row back up
  await page.mouse.move(p.x + g.curColWidth, p.y + row, { steps: 8 });
  await page.waitForTimeout(100);
  check('and follows it back up by a row', (await places()) === '1:1,1 | 2:1,2', await places());
  await page.mouse.up();
  await page.waitForTimeout(300);
  check('the drop keeps both there', (await places()) === '1:1,1 | 2:1,2', await places());
  check('with no overlap', !overlaps(await items(page)).length, overlaps(await items(page)));
});

test('#635: with pushLine the items of the rows below a pushed item move down with it, and come back', async ({ page }) => {
  await setup(page, fixedGrid({ pushLine: true, pushDirections: { north: false, east: false, south: true, west: false } }), [
    { id: 1, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 2, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 3, x: 2, y: 1, cols: 1, rows: 1 },
    { id: 4, x: 2, y: 0, cols: 1, rows: 1 }
  ]);
  const g = await grid(page);
  const places = async () =>
    (await items(page))
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(i => `${i.id}:${i.x},${i.y}`)
      .join(' | ');
  const p = await press(page, 1);
  await page.mouse.move(p.x, p.y + g.curRowHeight, { steps: 10 });
  await page.waitForTimeout(100);
  check(
    'the item beside the pushed one moves down with it; the one above stays',
    (await places()) === '1:0,1 | 2:0,2 | 3:2,2 | 4:2,0',
    await places()
  );
  // away to the side: both are back
  await page.mouse.move(p.x + g.curColWidth, p.y, { steps: 10 });
  await page.waitForTimeout(100);
  check('they come back when the dragged item leaves', (await places()) === '1:1,0 | 2:0,1 | 3:2,1 | 4:2,0', await places());
  await page.mouse.move(p.x, p.y + g.curRowHeight, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  check('the drop keeps the row that was made', (await places()) === '1:0,1 | 2:0,2 | 3:2,2 | 4:2,0', await places());
});
