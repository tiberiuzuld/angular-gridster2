import { CDPSession, Page, test } from '@playwright/test';
import { check, fixedGrid, item, setup } from './helpers';

test.use({ hasTouch: true });

/** a touch drag in 10 steps, sent through the Chrome DevTools protocol: Playwright has no touch move */
async function touchDrag(page: Page, client: CDPSession, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  // a small touch: Chrome moves a larger one onto a nearby element that has listeners, such as a resize handle
  const at = (i: number) => [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10, radiusX: 0.5, radiusY: 0.5 }];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 10; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
    await page.waitForTimeout(20);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400);
}

test('touch listeners say whether they are passive, so Chrome reports no violation (#948, #420)', async ({ page, browserName }) => {
  // Chrome warns about a touchstart, touchmove or wheel listener added without the passive option
  await page.addInitScript(() => {
    const unspecified: [string, Element][] = [];
    (window as unknown as { __unspecified: [string, Element][] }).__unspecified = unspecified;
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions
    ) {
      if (
        this instanceof Element &&
        /^(touchstart|touchmove|wheel|mousewheel)$/.test(type) &&
        !(typeof options === 'object' && 'passive' in options)
      ) {
        unspecified.push([type, this]);
      }
      return add.call(this, type, listener, options);
    };
  });
  await setup(page, fixedGrid({ enableEmptyCellDrag: true }), [{ id: 1, x: 0, y: 0, cols: 2, rows: 2 }]);
  // the listeners of a drag and a resize are added when they start
  if (browserName === 'chromium') {
    const client = await page.context().newCDPSession(page);
    const it = await item(page, 1);
    await touchDrag(page, client, { x: it.rect.left + 50, y: it.rect.top + 50 }, 110, 0);
    const moved = await item(page, 1);
    await touchDrag(page, client, { x: moved.rect.right - 3, y: moved.rect.bottom - 3 }, 110, 0);
  }
  // the library's elements, not the demo's content of the items
  const unspecified = await page.evaluate(() =>
    (window as unknown as { __unspecified: [string, Element][] }).__unspecified
      .filter(([, el]) => el.matches('gridster, gridster-item, .gridster-item-resizable-handler'))
      .map(([type, el]) => `${type} on ${el.tagName.toLowerCase()}.${el.className}`)
  );
  check('no touch listener without the passive option', unspecified.length === 0, [...new Set(unspecified)]);
});

test('touch drag, and touch resize from a handle', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'touch moves are sent through the Chrome DevTools protocol');
  const client = await page.context().newCDPSession(page);
  await setup(page, fixedGrid(), [{ id: 1, x: 0, y: 0, cols: 2, rows: 2 }]);
  const it = await item(page, 1);
  await touchDrag(page, client, { x: it.rect.left + 50, y: it.rect.top + 50 }, 110, 110);
  const moved = await item(page, 1);
  check('a touch drag moves the item one cell right and down', moved.x === 1 && moved.y === 1 && moved.cols === 2, moved);

  // the south-east handle
  await touchDrag(page, client, { x: moved.rect.right - 3, y: moved.rect.bottom - 3 }, 110, 0);
  const resized = await item(page, 1);
  check('a touch on the resize handle resizes the item', resized.x === 1 && resized.y === 1 && resized.cols === 3 && resized.rows === 2, resized);
});

// #904: the stacked items of the mobile layout scroll by touch, whatever the grid type
test('the mobile layout scrolls with a touch swipe', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'touch moves are sent through the Chrome DevTools protocol');
  const client = await page.context().newCDPSession(page);
  const dashboard = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, x: 0, y: i, cols: 2, rows: 1 }));
  for (const gridType of ['verticalFixed', 'scrollVertical', 'fixed', 'fit']) {
    for (const enableEmptyCellDrag of [false, true]) {
      await setup(page, fixedGrid({ gridType, mobileBreakpoint: 5000, minRows: 8, maxRows: 8, enableEmptyCellDrag }), dashboard, '', {
        height: '500px'
      });
      const g = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('gridster')!;
        return { mobile: el.classList.contains('mobile'), scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
      });
      const it = await item(page, 1);
      await touchDrag(page, client, { x: it.rect.left + 50, y: it.rect.top + 60 }, 0, -200);
      const scrollTop = await page.evaluate(() => document.querySelector('gridster')!.scrollTop);
      check(`${gridType}${enableEmptyCellDrag ? ' with empty cell drag' : ''}: swiping up on an item scrolls the grid`, g.mobile && scrollTop > 100, {
        ...g,
        scrollTop
      });
    }
  }
});
