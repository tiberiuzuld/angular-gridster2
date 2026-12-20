import { Page, test } from '@playwright/test';
import { check, Rect } from './helpers';

interface Place {
  id: number;
  x: number;
  y: number;
  cols: number;
  rows: number;
}

/** the options of both grids: each lets its items out and takes those of the other */
const setup = {
  'draggable.enabled': true,
  'draggable.dragOut': true,
  acceptItems: true,
  pushItems: true,
  swap: false,
  mobileBreakpoint: 0,
  minCols: 4,
  maxCols: 4,
  minRows: 4,
  maxRows: 4,
  displayGrid: 'always'
};

/** the demo with two grids, and the items of the tests in them */
async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(`?grids=2&o=${encodeURIComponent(JSON.stringify(setup))}`, { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    host.first.set([
      { cols: 2, rows: 1, y: 0, x: 0, id: 1 },
      { cols: 1, rows: 1, y: 0, x: 2, id: 2 },
      { cols: 1, rows: 2, y: 1, x: 0, id: 3 },
      { cols: 2, rows: 2, y: 1, x: 1, id: 4 }
    ]);
    host.second.set([
      { cols: 1, rows: 1, y: 0, x: 0, id: 5 },
      { cols: 2, rows: 1, y: 2, x: 1, id: 6 }
    ]);
  });
  await page.waitForTimeout(700);
}

const lists = (page: Page): Promise<{ first: Place[]; second: Place[] }> =>
  page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    const places = (list: Place[]): Place[] => list.map(i => ({ id: i.id, x: i.x, y: i.y, cols: i.cols, rows: i.rows }));
    return { first: places(host.first()), second: places(host.second()) };
  });

const rectOf = (page: Page, selector: string, index = 0): Promise<Rect> =>
  page.evaluate(
    ([selector, index]) => {
      const r = document.querySelectorAll(selector as string)[index as number].getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    },
    [selector, index] as const
  );

/** the element of an item, where it is and how it is positioned */
const itemEl = (page: Page, id: number): Promise<{ rect: Rect; position: string; outside: boolean; grid: number } | null> =>
  page.evaluate(id => {
    const el = [...document.querySelectorAll('gridster-item')].find(el => ng.getComponent(el).item().id === id);
    if (!el) {
      return null;
    }
    const r = el.getBoundingClientRect();
    return {
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      position: getComputedStyle(el).position,
      outside: el.classList.contains('gridster-item-outside'),
      grid: [...document.querySelectorAll('gridster')].indexOf(el.closest('gridster')!)
    };
  }, id);

/** the preview of each grid: its box when it shows */
const previews = (page: Page): Promise<(Rect | null)[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('gridster-preview')].map(el => {
      if (getComputedStyle(el).display === 'none') {
        return null;
      }
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    })
  );

/** the top left corner of a cell of a grid, in the window */
async function cell(page: Page, grid: number, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([grid, x, y]) => {
      const el = document.querySelectorAll('gridster')[grid];
      const c = ng.getComponent(el);
      const r = el.getBoundingClientRect();
      const margin = c.$options().margin;
      return { x: r.left + margin + x * c.curColWidth, y: r.top + margin + y * c.curRowHeight };
    },
    [grid, x, y] as const
  );
}

const GRAB = 12;

/** presses an item near its top left corner, and moves its corner to a point in a few steps */
async function dragTo(page: Page, id: number, to: { x: number; y: number }): Promise<void> {
  const it = (await itemEl(page, id))!;
  await page.mouse.move(it.rect.left + GRAB, it.rect.top + GRAB);
  await page.mouse.down();
  await page.mouse.move(to.x + GRAB, to.y + GRAB, { steps: 12 });
  await page.waitForTimeout(100);
}

test('#245: an item is dragged out of its grid onto a free place of another grid', async ({ page }) => {
  await open(page);
  const before = await lists(page);
  const to = await cell(page, 1, 3, 3);
  await dragTo(page, 2, { x: to.x + 6, y: to.y - 5 });

  const dragged = (await itemEl(page, 2))!;
  check('outside, the item is fixed to the window under the pointer', dragged.outside && dragged.position === 'fixed', dragged);
  check('with its corner where the pointer holds it', Math.abs(dragged.rect.left - to.x - 6) < 1.5 && Math.abs(dragged.rect.top - to.y + 5) < 1.5, {
    rect: dragged.rect,
    to
  });
  const [own, other] = await previews(page);
  check('its own grid shows no preview', own === null, own);
  check('the other grid shows the cell it would get', !!other && Math.abs(other.left - to.x) < 1.5 && Math.abs(other.top - to.y) < 1.5, {
    other,
    to
  });
  check('nothing changes before the drop', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));

  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await lists(page);
  check('the item left the first list', !after.first.some(i => i.id === 2) && after.first.length === before.first.length - 1, after.first);
  const moved = after.second.find(i => i.id === 2);
  check('and is in the second one at the cell shown', !!moved && moved.x === 3 && moved.y === 3 && moved.cols === 1 && moved.rows === 1, moved);
  const el = (await itemEl(page, 2))!;
  check('its element is in the second grid, at that cell', el.grid === 1 && !el.outside && el.position === 'absolute', el);
  check('where the preview was', Math.abs(el.rect.left - to.x) < 1.5 && Math.abs(el.rect.top - to.y) < 1.5, { rect: el.rect, to });
  check(
    'no preview is left',
    (await previews(page)).every(p => p === null),
    await previews(page)
  );
});

/** where each grid shows its items now, pushed ones included */
const shown = (page: Page): Promise<{ id: number; x: number; y: number; cols: number; rows: number; grid: number }[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('gridster-item')].map(el => {
      const c = ng.getComponent(el);
      const i = c.$item();
      return {
        id: c.item().id as number,
        x: i.x as number,
        y: i.y as number,
        cols: i.cols as number,
        rows: i.rows as number,
        grid: [...document.querySelectorAll('gridster')].indexOf(el.closest('gridster')!)
      };
    })
  );

test('#245: the other grid pushes its items out of the way of the item, and puts them back when it leaves', async ({ page }) => {
  await open(page);
  const before = await lists(page);
  const home = (await itemEl(page, 2))!.rect;

  // on item 5 of the second grid, at 0,0
  const taken = await cell(page, 1, 0, 0);
  await dragTo(page, 2, taken);
  let five = (await shown(page)).find(i => i.id === 5)!;
  check('the item there is pushed away', five.x !== 0 || five.y !== 0, five);
  const preview = (await previews(page))[1];
  check('and the grid shows the cell for the item', !!preview && Math.abs(preview.left - taken.x) < 1.5 && Math.abs(preview.top - taken.y) < 1.5, {
    preview,
    taken
  });
  check('nothing changes in the lists before the drop', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));

  // away, to where there is no grid: the bar above the grids
  const first = await rectOf(page, 'gridster', 0);
  await page.mouse.move(first.left + 200, first.top - 25, { steps: 8 });
  await page.waitForTimeout(100);
  five = (await shown(page)).find(i => i.id === 5)!;
  check('the pushed item goes back as the item leaves', five.x === 0 && five.y === 0, five);
  check('with no preview left', (await previews(page))[1] === null, await previews(page));
  check('outside over no grid', (await itemEl(page, 2))!.outside, await itemEl(page, 2));
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('a drop there leaves the lists as they were', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));
  const el = (await itemEl(page, 2))!;
  check(
    'and the item is back at its place',
    el.grid === 0 && !el.outside && Math.abs(el.rect.left - home.left) < 1.5 && Math.abs(el.rect.top - home.top) < 1.5,
    el
  );

  // on item 5 again, and dropped
  await dragTo(page, 2, taken);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await lists(page);
  const moved = after.second.find(i => i.id === 2);
  const pushed = after.second.find(i => i.id === 5)!;
  check('the drop puts the item on that place', !!moved && moved.x === 0 && moved.y === 0 && !after.first.some(i => i.id === 2), after);
  check('and keeps the pushed item where it was pushed to', pushed.x !== 0 || pushed.y !== 0, pushed);
  const all = (await shown(page)).filter(i => i.grid === 1);
  const overlapping = all.filter(a => all.some(b => a !== b && a.x < b.x + b.cols && a.x + a.cols > b.x && a.y < b.y + b.rows && a.y + a.rows > b.y));
  check('with no overlap in the second grid', !overlapping.length && all.length === 3, all);
  const g = await page.evaluate(() => [...document.querySelectorAll('gridster')].map(el => ng.getComponent(el).dragInProgress));
  check('no drag is left in progress', !g.some(Boolean), g);
});

test('#245: over an item the other grid cannot push the item has no place, and a drop puts it back', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    // in place: the grid has the list itself
    host.second.update((list: Place[]) => [{ ...list[0], dragEnabled: false }, ...list.slice(1)]);
    ng.applyChanges(host);
  });
  await page.waitForTimeout(300);
  const before = await lists(page);
  const taken = await cell(page, 1, 0, 0);
  await dragTo(page, 2, taken);
  check('no preview over the item that stays', (await previews(page))[1] === null, await previews(page));
  const five = (await shown(page)).find(i => i.id === 5)!;
  check('which is not pushed', five.x === 0 && five.y === 0, five);
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('the lists stay as they were', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));
  const el = (await itemEl(page, 2))!;
  check('and the item is back in its grid', el.grid === 0 && !el.outside, el);
});

test('#245: a drop outside the grids goes to dropOutsideCallback, and the item goes back to its place', async ({ page }) => {
  await open(page);
  const before = await lists(page);
  const home = (await itemEl(page, 6))!.rect;
  // the panel under the grids
  const panel = await rectOf(page, '.wb-strip');
  await dragTo(page, 6, { x: panel.left + 300, y: panel.top + 60 });
  check('the item is outside its grid', (await itemEl(page, 6))!.outside, await itemEl(page, 6));
  await page.mouse.up();
  await page.waitForTimeout(500);
  const calls = await page.evaluate(() =>
    ng
      .getOwningComponent(document.querySelector('gridster'))
      .log()
      .map((entry: { name: string; text: string }) => `${entry.name} ${entry.text}`)
  );
  check(
    'the callback is called with the item',
    calls.some((call: string) => /^draggable\.dropOutsideCallback item 6/.test(call)),
    calls
  );
  check('the lists stay as they were', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));
  const el = (await itemEl(page, 6))!;
  check(
    'and the item is back at its place',
    el.grid === 1 && !el.outside && Math.abs(el.rect.left - home.left) < 1.5 && Math.abs(el.rect.top - home.top) < 1.5,
    el
  );
});

test('#245: an item that comes back into its grid is dragged in it as before, and what it pushed goes back as it leaves', async ({ page }) => {
  await open(page);
  // item 2 (1x1 at 2,0) onto item 1 (2x1 at 0,0), which it pushes
  const onto = await cell(page, 0, 1, 0);
  await dragTo(page, 2, onto);
  let state = await page.evaluate(() =>
    [...document.querySelectorAll('gridster-item')].map(el => {
      const c = ng.getComponent(el);
      return { id: c.item().id as number, x: c.$item().x as number, y: c.$item().y as number };
    })
  );
  const pushed = state.find(i => i.id === 1)!;
  check('item 1 is pushed during the drag', pushed.x !== 0 || pushed.y !== 0, state);

  // out, above the grid
  const first = await rectOf(page, 'gridster', 0);
  await page.mouse.move(first.left + 150, first.top - 25, { steps: 8 });
  await page.waitForTimeout(100);
  state = await page.evaluate(() =>
    [...document.querySelectorAll('gridster-item')].map(el => {
      const c = ng.getComponent(el);
      return { id: c.item().id as number, x: c.$item().x as number, y: c.$item().y as number };
    })
  );
  check('outside', (await itemEl(page, 2))!.outside, await itemEl(page, 2));
  check('item 1 is back at its place', state.find(i => i.id === 1)!.x === 0 && state.find(i => i.id === 1)!.y === 0, state);

  // back in, to the free cell 3,0
  const free = await cell(page, 0, 3, 0);
  await page.mouse.move(free.x + GRAB + 4, free.y + GRAB + 4, { steps: 8 });
  await page.waitForTimeout(100);
  const inside = (await itemEl(page, 2))!;
  check('inside again, positioned by its grid', !inside.outside && inside.position === 'absolute', inside);
  check('its grid shows the preview again', (await previews(page))[0] !== null, await previews(page));
  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await lists(page);
  const moved = after.first.find(i => i.id === 2);
  check('and is dropped in its own grid', !!moved && moved.x === 3 && moved.y === 0, after.first);
  check('the second list did not change', after.second.length === 2, after.second);
});

test('#245: a grid takes only the items its acceptItems function says yes to', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    host.takenSecond.set({ ...host.secondOptions(), acceptItems: (item: { id: number }) => item.id !== 2 });
    ng.applyChanges(host);
  });
  await page.waitForTimeout(300);
  const before = await lists(page);
  const to = await cell(page, 1, 3, 3);

  await dragTo(page, 2, to);
  check(
    'an item it does not take is outside, with no preview',
    (await itemEl(page, 2))!.outside && (await previews(page))[1] === null,
    await previews(page)
  );
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('and stays in its list', JSON.stringify(await lists(page)) === JSON.stringify(before), await lists(page));

  await dragTo(page, 3, to);
  check('an item it takes shows its preview', (await previews(page))[1] !== null, await previews(page));
  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await lists(page);
  // 1x2 at the last row would end past the grid: it is kept inside
  const moved = after.second.find(i => i.id === 3);
  check('and moves to the second list, inside the grid', !!moved && moved.x === 3 && moved.y === 2, after.second);
});

test('#710: an item dropped on another grid takes the others of its group with it, and they follow it again after it comes back', async ({
  page
}) => {
  await open(page);
  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    host.first.set([
      { cols: 1, rows: 1, y: 0, x: 0, id: 1, group: 'a' },
      { cols: 1, rows: 1, y: 1, x: 1, id: 2, group: 'a' },
      { cols: 1, rows: 1, y: 3, x: 3, id: 3 }
    ]);
    host.second.set([{ cols: 1, rows: 1, y: 3, x: 3, id: 5 }]);
  });
  await page.waitForTimeout(700);
  const places = async () => {
    const all = await lists(page);
    const text = (list: Place[]) =>
      list
        .slice()
        .sort((a, b) => a.id - b.id)
        .map(i => `${i.id}:${i.x},${i.y}`)
        .join(' ');
    return `${text(all.first)} / ${text(all.second)}`;
  };

  // out over the other grid, and back into its own, a column further
  const away = await cell(page, 1, 1, 1);
  await dragTo(page, 1, away);
  const waiting = (await itemEl(page, 2))!;
  const home = await cell(page, 0, 1, 1);
  check(
    'while the item is outside, the other of its group waits at its place',
    Math.abs(waiting.rect.left - home.x) < 2 && Math.abs(waiting.rect.top - home.y) < 2,
    {
      rect: waiting.rect,
      home
    }
  );
  const shown = await rectOf(page, 'gridster-preview.gridster-preview-group').catch(() => null);
  const there = await cell(page, 1, 2, 2);
  check(
    'the other grid shows where the other of the group would go',
    !!shown && Math.abs(shown.left - there.x) < 2 && Math.abs(shown.top - there.y) < 2,
    {
      shown,
      there
    }
  );
  const back = await cell(page, 0, 1, 0);
  await page.mouse.move(back.x + GRAB, back.y + GRAB, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('and no more once the item has left it', (await page.locator('gridster-preview.gridster-preview-group').count()) === 0);
  check('back in its grid the group follows it again', (await places()) === '1:1,0 2:2,1 3:3,3 / 5:3,3', await places());

  // dropped on the other grid: both go, as far from each other as they were
  await dragTo(page, 1, await cell(page, 1, 0, 2));
  await page.mouse.up();
  await page.waitForTimeout(500);
  check('a drop on the other grid moves the group there', (await places()) === '3:3,3 / 1:0,2 2:1,3 5:3,3', await places());
  check('both items are in the other grid', (await itemEl(page, 1))!.grid === 1 && (await itemEl(page, 2))!.grid === 1);

  // where the other of the group would be outside the grid, it gets the first free cells
  await dragTo(page, 2, await cell(page, 0, 0, 0));
  await page.mouse.up();
  await page.waitForTimeout(500);
  const end = await lists(page);
  const one = end.first.find(i => i.id === 1);
  check(
    'the dragged item is where it was dropped',
    end.first.some(i => i.id === 2 && i.x === 0 && i.y === 0),
    end.first
  );
  check('the other one, with no room at its distance, is on the first free cells', !!one && one.x === 1 && one.y === 0, end.first);
  check('and no item is left behind', end.second.length === 1, end.second);
});
