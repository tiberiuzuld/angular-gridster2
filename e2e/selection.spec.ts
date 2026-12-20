import { Page, test } from '@playwright/test';
import { check } from './helpers';

const setup = { 'draggable.enabled': true, 'selectable.enabled': true, pushItems: true, swap: false, displayGrid: 'always' };

/** the demo with the selection on, and the items of the tests */
async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(`?o=${encodeURIComponent(JSON.stringify(setup))}`, { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.evaluate(() =>
    ng.getOwningComponent(document.querySelector('gridster')).first.set([
      { cols: 2, rows: 1, y: 0, x: 0, id: 1 },
      { cols: 2, rows: 2, y: 0, x: 2, id: 2 },
      { cols: 1, rows: 1, y: 0, x: 4, id: 3 },
      { cols: 1, rows: 1, y: 1, x: 0, id: 4 },
      { cols: 1, rows: 1, y: 1, x: 1, id: 5 },
      { cols: 2, rows: 1, y: 2, x: 0, id: 6 },
      { cols: 1, rows: 2, y: 1, x: 4, id: 7 }
    ])
  );
  await page.waitForTimeout(700);
}

/** the ids the api gives, the ids of the items with the class, and what the page shows from the callback */
const selection = (page: Page): Promise<{ api: number[]; marked: number[]; shown: string }> =>
  page.evaluate(() => {
    const grid = ng.getComponent(document.querySelector('gridster'));
    return {
      api: grid.api.getSelectedItems().map((i: { id: number }) => i.id),
      marked: [...document.querySelectorAll('gridster-item.gridster-item-selected')].map(el => ng.getComponent(el).item().id as number).sort(),
      // what the callback of the config told the page
      shown:
        'Selected: ' +
        (ng
          .getOwningComponent(document.querySelector('gridster'))
          .selected()
          .map((i: { id: number }) => i.id)
          .join(', ') || 'none')
    };
  });

const item = (page: Page, id: number) =>
  page.evaluate(id => {
    const el = [...document.querySelectorAll('gridster-item')].find(el => ng.getComponent(el).item().id === id)!;
    const c = ng.getComponent(el);
    const r = el.getBoundingClientRect();
    return { x: c.$item().x as number, y: c.$item().y as number, left: r.left, top: r.top, outline: getComputedStyle(el).outlineStyle };
  }, id);

async function click(page: Page, id: number, modifiers: ('Control' | 'Shift')[] = []): Promise<void> {
  const it = await item(page, id);
  for (const key of modifiers) {
    await page.keyboard.down(key);
  }
  await page.mouse.click(it.left + 15, it.top + 15);
  for (const key of modifiers) {
    await page.keyboard.up(key);
  }
  await page.waitForTimeout(100);
}

test('#267: items are selected with a click, with Ctrl and with Shift, and none with a click on the grid', async ({ page }) => {
  await open(page);
  await click(page, 1);
  let s = await selection(page);
  check('a click selects the item', s.api.join() === '1' && s.marked.join() === '1' && s.shown === 'Selected: 1', s);
  check('with an outline', (await item(page, 1)).outline === 'solid', await item(page, 1));

  await click(page, 3, ['Control']);
  s = await selection(page);
  check('Ctrl adds an item', s.api.join() === '1,3' && s.marked.join() === '1,3' && s.shown === 'Selected: 1, 3', s);
  await click(page, 1, ['Control']);
  s = await selection(page);
  check('and takes one out', s.api.join() === '3' && s.marked.join() === '3', s);

  // row by row: 1 2 3 / 4 5 7 / 6
  await click(page, 5, ['Shift']);
  s = await selection(page);
  check(
    'Shift selects from the last item pressed up to the item, in the order of the grid',
    s.api.join() === '1,2,3,4,5' && s.marked.join() === '1,2,3,4,5',
    s
  );

  // a free cell of the grid: the fourth of the last row
  const free = await page.evaluate(() => {
    const el = document.querySelector('gridster')!;
    const c = ng.getComponent(el);
    const r = el.getBoundingClientRect();
    return { x: r.left + c.$options().margin + 3.5 * c.curColWidth, y: r.top + c.$options().margin + 2.5 * c.curRowHeight };
  });
  await page.mouse.click(free.x, free.y);
  await page.waitForTimeout(100);
  s = await selection(page);
  check('a click on the grid selects none', s.api.length === 0 && s.marked.length === 0 && s.shown === 'Selected: none', s);
});

test('#267: a drag selects the item it moves, and a removed item leaves the selection', async ({ page }) => {
  await open(page);
  await click(page, 1);
  const before = await item(page, 3);
  await page.mouse.move(before.left + 15, before.top + 15);
  await page.mouse.down();
  await page.mouse.move(before.left + 15, before.top + 15 + 3 * 80, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await item(page, 3);
  let s = await selection(page);
  check('the dragged item moved', after.y > before.y, { before, after });
  check('and is the selected one', s.api.join() === '3' && s.marked.join() === '3', s);

  await click(page, 4, ['Control']);
  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await page.getByRole('button', { name: 'Remove 2 selected' }).click();
  await page.waitForTimeout(300);
  s = await selection(page);
  const left = await page.evaluate(() => [...document.querySelectorAll('gridster-item')].map(el => ng.getComponent(el).item().id as number).sort());
  check('the selected items are removed', left.join() === '1,2,5,6,7', left);
  check('and the selection is empty', s.api.length === 0 && s.marked.length === 0 && s.shown === 'Selected: none', s);

  await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster'));
    ng.getComponent(document.querySelector('gridster')).api.setSelectedItems(host.first());
  });
  await page.waitForTimeout(200);
  s = await selection(page);
  check('the api selects all the items', s.api.length === 5 && s.marked.join() === '1,2,5,6,7', s);
});

test('#267: the keyboard selects the focused item, adds to the selection, and selects all or none', async ({ page }) => {
  await open(page);
  const focus = (id: number) =>
    page.evaluate(
      id => ([...document.querySelectorAll('gridster-item')].find(el => ng.getComponent(el).item().id === id) as HTMLElement).focus(),
      id
    );
  const scrollTop = () => page.evaluate(() => document.querySelector('app-workbench')!.scrollTop);
  const scrolled = await scrollTop();

  await focus(2);
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  let s = await selection(page);
  check('Space selects the focused item', s.api.join() === '2' && s.marked.join() === '2' && s.shown === 'Selected: 2', s);
  check('and does not scroll the page', (await scrollTop()) === scrolled, { before: scrolled, after: await scrollTop() });

  await focus(4);
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(100);
  s = await selection(page);
  check('Ctrl with Enter adds the focused item', s.api.join() === '2,4' && s.marked.join() === '2,4', s);

  await focus(5);
  await page.keyboard.press('Shift+Space');
  await page.waitForTimeout(100);
  s = await selection(page);
  check('Shift selects up to the focused item', s.api.join() === '4,5' && s.marked.join() === '4,5', s);

  await page.keyboard.press('Control+a');
  await page.waitForTimeout(100);
  s = await selection(page);
  check('Ctrl with A selects all, in the order of the grid', s.api.join() === '1,2,3,4,5,7,6', s);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  s = await selection(page);
  check('Escape selects none', s.api.length === 0 && s.marked.length === 0 && s.shown === 'Selected: none', s);

  // Tab reaches the items
  await focus(1);
  // past the button of the item that removes it
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  const focused = await page.evaluate(() => document.activeElement?.nodeName);
  check('the items take the focus with Tab', focused === 'GRIDSTER-ITEM', focused);
});
