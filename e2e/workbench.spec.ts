import { Page, test } from '@playwright/test';
import { check } from './helpers';

/** the demo: every option of the config is set on its page, and reaches the grid */

const errorsOf = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|fonts\.g|net::ERR/.test(m.text())) {
      errors.push(m.text().slice(0, 300));
    }
  });
  return errors;
};

async function open(page: Page, query = ''): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(query, { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.waitForTimeout(500);
}

/** what the first grid has for an option, after its own merge with the defaults */
const inGrid = (page: Page, path: string) =>
  page.evaluate(path => {
    const options = ng.getComponent(document.querySelector('gridster')!).$options();
    return (
      path.split('.').reduce((at: Record<string, unknown> | undefined, key: string) => at?.[key] as Record<string, unknown> | undefined, options) ??
      null
    );
  }, path);

test('the inspector has every option of the config, and the callbacks list the rest', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(() => {
    const host = ng.getOwningComponent(document.querySelector('gridster')!);
    const options = ng.getComponent(document.querySelector('gridster')!).$options();
    const leaves: string[] = [];
    const walk = (at: Record<string, unknown>, prefix: string) => {
      for (const [key, value] of Object.entries(at)) {
        if (value && typeof value === 'object' && !Array.isArray(value) && typeof value !== 'function' && key !== 'items' && key !== 'api') {
          walk(value as Record<string, unknown>, `${prefix}${key}.`);
        } else {
          leaves.push(prefix + key);
        }
      }
    };
    walk(options, '');
    return { leaves, callbacks: host.events.map((e: { path: string }) => e.path) as string[] };
  });
  // closed groups are in the page too
  const shown = await page.locator('.wb-option code').allTextContents();
  const known = new Set([...shown, ...result.callbacks, 'items', 'api']);
  const missing = result.leaves.filter(path => !known.has(path));
  check('no option of the grid is missing from the page', !missing.length, missing);
  // these two have no value until they are set
  const unset = ['draggable.axis', 'keyboardAnnouncement'];
  const unknown = [...shown, ...result.callbacks].filter(path => !result.leaves.includes(path) && !unset.includes(path));
  check('and the page has no option the grid does not have', !unknown.length, unknown);
  check('with all of them there', shown.length === 104 && result.callbacks.length === 22, [shown.length, result.callbacks.length]);
});

// in parts that run side by side: each one sets every fourth option
const PARTS = 4;
for (let part = 0; part < PARTS; part++) {
  test(`every option set in the inspector reaches the grid, shows in the config and in the link, and goes back with a reset (${part + 1}/${PARTS})`, async ({
    page
  }) => {
    test.setTimeout(240_000);
    const errors = errorsOf(page);
    await open(page);
    await page.getByRole('button', { name: 'Read only' }).click();
    // all the groups open, and stay open
    await page.evaluate(() =>
      document.querySelectorAll<HTMLElement>('.wb-inspector details:not([open]) > summary').forEach(summary => summary.click())
    );
    await page.waitForTimeout(200);
    const all = await page.locator('.wb-option code').allTextContents();
    const paths = all.filter((_, index) => index % PARTS === part);
    const failed: unknown[] = [];
    for (const path of paths) {
      const row = page.locator('.wb-option', { has: page.locator('code', { hasText: new RegExp(`^${path.replace(/\./g, '\\.')}$`) }) });
      const control = row.locator('input, select');
      const before = await inGrid(page, path);
      const kind = await control.evaluate(el => (el instanceof HTMLSelectElement ? 'choice' : (el as HTMLInputElement).type));
      let expected: unknown;
      if (kind === 'checkbox') {
        expected = !before;
        await control.click();
      } else if (kind === 'number') {
        const step = Number(await control.getAttribute('step')) || 1;
        const max = await control.getAttribute('max');
        const from = (before as number | null) ?? 1;
        // a step up, or down from a value that is at the most the option can have
        const up = Math.round(from * 10 + step * 10) / 10;
        expected = max !== null && up > Number(max) ? Math.round(from * 10 - step * 10) / 10 : up;
        await control.fill(String(expected));
        await control.blur();
      } else if (kind === 'text') {
        expected = 'wb-test';
        await control.fill('wb-test');
        await control.blur();
      } else {
        const values = await control.locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value));
        const current = await control.inputValue();
        expected = values.find(value => value !== current);
        await control.selectOption(expected as string);
      }
      await page.waitForTimeout(60);
      const after = await inGrid(page, path);
      const key = path.split('.').pop()!;
      const code = (await page.locator('.wb-strip pre').textContent()) ?? '';
      const link = decodeURIComponent(page.url());
      const marked = await row.evaluate(el => el.classList.contains('wb-changed'));
      const items = await page.locator('gridster-item').count();
      if (after !== expected || !code.includes(`${key}:`) || !link.includes(`"${path}"`) || !marked || !items) {
        failed.push({ path, before, expected, after, inCode: code.includes(`${key}:`), inLink: link.includes(`"${path}"`), marked, items });
      }
      await page.getByRole('button', { name: 'Reset to defaults' }).click();
      await page.waitForTimeout(40);
      const back = await inGrid(page, path);
      if (back !== before) {
        failed.push({ path, reset: back, before });
      }
    }
    check(`all ${paths.length} of the ${all.length} options work`, !failed.length && all.length === 104 && paths.length > 20, failed.slice(0, 12));
    check('with no error on the page', !errors.length, errors.slice(0, 5));
  });
}

test('every preset loads, and a link opens the same setup', async ({ page }) => {
  const errors = errorsOf(page);
  await open(page);
  const names = await page.locator('.wb-preset').allTextContents();
  for (const name of names.map(n => n.trim())) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(250);
    const pressed = await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
    const grids = await page.locator('gridster').count();
    check(`${name} is loaded`, pressed === 'true' && grids === (name === 'Two boards' ? 2 : 1), { pressed, grids });
  }
  await page.getByRole('button', { name: 'Keyboard only', exact: true }).click();
  await page.getByLabel('Search options').fill('margin');
  await page.locator('[id="margin"]').fill('24');
  await page.locator('[id="margin"]').blur();
  await page.waitForTimeout(200);
  const url = page.url();
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.waitForTimeout(400);
  check('the link gives the margin back', (await inGrid(page, 'margin')) === 24, await inGrid(page, 'margin'));
  check('and the keyboard drag', (await inGrid(page, 'draggable.keyboard')) === true, await inGrid(page, 'draggable.keyboard'));
  check('with no error on the page', !errors.length, errors.slice(0, 5));
});

test('a drag is logged in the callbacks, an item takes its own settings, and every method of the api answers', async ({ page }) => {
  const errors = errorsOf(page);
  await open(page);
  await page.getByRole('button', { name: 'Dashboard editor', exact: true }).click();
  await page.waitForTimeout(300);
  const place = (id: number) =>
    page.evaluate(id => {
      const el = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === id)!;
      const i = ng.getComponent(el).$item();
      const r = el.getBoundingClientRect();
      return {
        x: i.x as number,
        y: i.y as number,
        dragEnabled: i.dragEnabled,
        layerIndex: i.layerIndex,
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height
      };
    }, id);
  const drag = async (id: number, dx: number, dy: number) => {
    const p = await place(id);
    await page.mouse.move(p.left + p.width / 2, p.top + p.height / 2);
    await page.mouse.down();
    await page.mouse.move(p.left + p.width / 2 + dx, p.top + p.height / 2 + dy, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const four = await place(4);
  await drag(4, 0, four.height * 1.2);
  const moved = await place(4);
  check('the item is dragged', moved.y > four.y, { four, moved });

  // the page draws after a click, not in it
  await page.getByRole('tab', { name: /Callbacks/ }).click();
  await page.locator('.wb-callbacks').waitFor();
  const log = (await page.locator('.wb-log li').allTextContents()).join('\n');
  check(
    'the drag is in the log',
    /draggable\.start/.test(log) && /draggable\.stop/.test(log) && /itemChangeCallback\s+item 4 at/.test(log),
    log.slice(0, 400)
  );
  check('all the callbacks are described', (await page.locator('.wb-callbacks dt').count()) === 22, await page.locator('.wb-callbacks dt').count());
  await page.getByRole('button', { name: 'Clear the log' }).click();
  await page.locator('.wb-log .wb-none').waitFor();
  check('the log is cleared', (await page.locator('.wb-log li code').count()) === 0, '');

  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await page.getByRole('button', { name: 'Settings of item 4' }).click();
  await page.getByRole('heading', { name: 'Settings of item 4' }).waitFor();
  check('every setting of an item is described', (await page.locator('.wb-field').count()) === 19, await page.locator('.wb-field').count());
  await page.locator('[id="item-dragEnabled"]').selectOption('false');
  await page.locator('[id="item-layerIndex"]').fill('2');
  await page.locator('[id="item-layerIndex"]').blur();
  await page.locator('[id="item-maxItemCols"]').fill('1');
  await page.locator('[id="item-maxItemCols"]').blur();
  await page.locator('[id="item-handle-se"]').uncheck();
  await page.waitForTimeout(300);
  const set = await place(4);
  const more = await page.evaluate(() => {
    const el = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 4)!;
    const i = ng.getComponent(el).$item();
    return { maxItemCols: i.maxItemCols, se: i.resizableHandles?.se };
  });
  check('the item takes its own settings', set.dragEnabled === false && set.layerIndex === 2 && more.maxItemCols === 1 && more.se === false, {
    set,
    more
  });
  await drag(4, 0, -set.height * 1.2);
  const still = await place(4);
  check('and is not dragged anymore', still.x === set.x && still.y === set.y, { set, still });
  // its place, set by hand
  await page.locator('[id="item-dragEnabled"]').selectOption('');
  await page.locator('[id="item-cols"]').fill('1');
  await page.locator('[id="item-cols"]').blur();
  await page.locator('[id="item-x"]').fill('5');
  await page.locator('[id="item-x"]').blur();
  await page.waitForTimeout(300);
  const typed = await place(4);
  check('a place typed in moves the item', typed.x === 5 && typed.dragEnabled === undefined, typed);

  const count = await page.locator('gridster-item').count();
  await page.locator('.wb-bar').getByRole('button', { name: 'Add item' }).click();
  await page.waitForTimeout(300);
  check('an item is added', (await page.locator('gridster-item').count()) === count + 1, '');
  await page
    .locator('.wb-items')
    .getByRole('button', { name: /^Remove item/ })
    .last()
    .click();
  await page.waitForTimeout(300);
  check('and removed', (await page.locator('gridster-item').count()) === count, '');

  // every method of the api answers
  await page.getByRole('tab', { name: 'API', exact: true }).click();
  await page.locator('.wb-methods').waitFor();
  const methods = await page.locator('.wb-methods dt code').allTextContents();
  check('the api is described', methods.length === 11, methods);
  for (const call of await page.locator('.wb-methods dt button').all()) {
    await call.click();
  }
  await page.waitForTimeout(200);
  const answers = await page
    .locator('.wb-answer')
    .evaluateAll(all => Object.fromEntries(all.map(a => [a.getAttribute('data-method'), a.textContent!.trim()])));
  check(
    'every method answers',
    Object.keys(answers).length === 11 &&
      /^Answer: (ok, at|not possible: noRoom)/.test(answers['updateItem']) &&
      /^Answer: ok, at \{ x: 0, y: 0, cols: 1, rows: 1 \}; moved: \[\d/.test(answers['addItem']) &&
      /^Answer: (ok, at|not possible: (noRoom|notAllowed))/.test(answers['canPlace']) &&
      /^Answer: true/.test(answers['getNextPossiblePosition']) &&
      /\{ x: \d+, y: \d+, cols: 1, rows: 1 \}/.test(answers['getFirstPossiblePosition']) &&
      /\{ x: \d+, y: \d+, cols: 1, rows: 1 \}/.test(answers['getLastPossiblePosition']) &&
      /the component of item 4: \d+ by \d+ pixels/.test(answers['getItemComponent']),
    answers
  );

  await page.getByRole('button', { name: 'Dark mode' }).click();
  await page.getByRole('button', { name: 'Light mode' }).waitFor();
  check('the dark mode is on', (await page.locator('.wb.wb-dark').count()) === 1, '');
  await page.getByRole('button', { name: 'Light mode' }).click();
  await page.getByRole('button', { name: 'Dark mode' }).waitFor();
  check('and off', (await page.locator('.wb.wb-dark').count()) === 0, '');
  check('with no error on the page', !errors.length, errors.slice(0, 5));
});

test('with two grids an item is dragged from one to the other', async ({ page }) => {
  const errors = errorsOf(page);
  await open(page);
  await page.getByRole('button', { name: 'Two boards', exact: true }).click();
  await page.waitForTimeout(500);
  const lists = () =>
    page.evaluate(() => {
      const host = ng.getOwningComponent(document.querySelector('gridster')!);
      return { first: host.first().map((i: { id: number }) => i.id) as number[], second: host.second().map((i: { id: number }) => i.id) as number[] };
    });
  const before = await lists();
  const from = (await page.locator('gridster').first().locator('gridster-item').nth(3).boundingBox())!;
  const to = (await page.locator('gridster').nth(1).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width - 60, to.y + to.height - 60, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await lists();
  check(
    'the item moved to the list of the second grid',
    after.first.length === before.first.length - 1 && after.second.length === before.second.length + 1,
    { before, after }
  );
  check('with no error on the page', !errors.length, errors.slice(0, 5));
});

test('the options and the panel under the grid are resized with their edges, and keep their size', async ({ page }) => {
  const errors = errorsOf(page);
  await open(page);
  const sizes = () =>
    page.evaluate(() => {
      const grid = document.querySelector('gridster') as HTMLElement;
      return {
        inspector: document.querySelector('.wb-inspector')!.getBoundingClientRect().width,
        strip: document.querySelector('.wb-strip-body')!.getBoundingClientRect().height,
        gridWidth: grid.getBoundingClientRect().width,
        gridHeight: grid.getBoundingClientRect().height,
        laidOutFor: ng.getComponent(grid).curWidth as number,
        inner: grid.clientWidth
      };
    });
  const pull = async (edge: string, dx: number, dy: number) => {
    const box = (await page.locator(edge).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 100));
    await page.mouse.down();
    // not past the window
    const x = Math.max(5, Math.min(box.x + box.width / 2 + dx, 1395));
    const y = Math.max(5, Math.min(box.y + Math.min(box.height / 2, 100) + dy, 895));
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const before = await sizes();
  await pull('.wb-edge-x', -160, 0);
  let now = await sizes();
  check(
    'the options are wider, and the grid narrower',
    Math.abs(now.inspector - before.inspector - 160) < 3 && Math.abs(before.gridWidth - now.gridWidth - 160) < 3,
    { before, now }
  );
  check('the grid is laid out for its new width', Math.abs(now.laidOutFor - now.inner) < 2, now);
  await pull('.wb-edge-y', 0, -120);
  now = await sizes();
  check(
    'the panel is higher, and the grid lower',
    Math.abs(now.strip - before.strip - 120) < 3 && Math.abs(before.gridHeight - now.gridHeight - 120) < 3,
    { before, now }
  );

  // with the keyboard
  await page.locator('.wb-edge-x').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const keyed = await sizes();
  check('the arrow keys on an edge resize too', Math.abs(now.inspector - keyed.inspector - 20) < 2, { now, keyed });

  // the limits
  await pull('.wb-edge-x', 900, 0);
  await pull('.wb-edge-y', 0, 900);
  const least = await sizes();
  check('a panel keeps a least size', Math.abs(least.inspector - 240) < 2 && Math.abs(least.strip - 70) < 2, least);
  await pull('.wb-edge-x', -1300, 0);
  const most = await sizes();
  check('and the grid keeps a part of the window', most.inspector <= 721 && most.gridWidth > 300, most);

  await page.reload();
  await page.waitForSelector('gridster-item');
  await page.waitForTimeout(400);
  const kept = await sizes();
  check('the sizes are kept for the next visit', Math.abs(kept.inspector - most.inspector) < 2 && Math.abs(kept.strip - least.strip) < 2, {
    kept,
    most,
    least
  });
  check('with no error on the page', !errors.length, errors.slice(0, 5));
});
