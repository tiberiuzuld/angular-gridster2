import { test } from '@playwright/test';
import { check } from './helpers';

test('with the keyboard preset of the demo an item is selected, moved and resized with the keys, and a screen reader is told', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('');
  await page.waitForSelector('gridster-item');
  await page.getByRole('button', { name: 'Keyboard only', exact: true }).click();
  await page.waitForTimeout(500);
  const state = () =>
    page.evaluate(() => {
      const el = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 3)!;
      const i = ng.getComponent(el).$item();
      const host = ng.getOwningComponent(document.querySelector('gridster'));
      return {
        x: i.x as number,
        y: i.y as number,
        cols: i.cols as number,
        rows: i.rows as number,
        selected: host.selected().map((item: { id: number }) => item.id) as number[],
        announced: document.querySelector('gridster .gridster-announcer')?.textContent ?? ''
      };
    });
  await page.evaluate(() => ([...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 3) as HTMLElement).focus());
  const key = async (k: string) => {
    await page.keyboard.press(k);
    await page.waitForTimeout(200);
  };
  const before = await state();
  await key('Space');
  let s = await state();
  check('Space selects and grabs the item', s.selected.join() === '3' && /^Grabbed at column 4, row 1/.test(s.announced), s);
  await key('ArrowDown');
  await key('Space');
  s = await state();
  check('the arrow moves it and Space drops it', s.x === before.x && s.y === before.y + 1 && /row 2/.test(s.announced), s);
  await key('Shift+Space');
  await key('ArrowDown');
  await key('Space');
  s = await state();
  check('Shift with Space resizes it', s.rows === before.rows + 1 && s.announced.length > 0, s);
  await key('Escape');
  s = await state();
  check('Escape selects none', s.selected.length === 0, s);
});
