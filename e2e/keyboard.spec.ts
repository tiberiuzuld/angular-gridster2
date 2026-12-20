import { test } from '@playwright/test';
import { check } from './helpers';

test('the keyboard demo page: an item is selected, moved and resized with the keys, and the page shows what is announced', async ({ page }) => {
  await page.goto('keyboard');
  await page.waitForSelector('gridster-item');
  await page.waitForTimeout(500);
  const state = () =>
    page.evaluate(() => {
      const el = [...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 3)!;
      const i = ng.getComponent(el).$item();
      const text = [...document.querySelectorAll('.selection-list')].map(e => e.textContent!.trim());
      return { x: i.x, y: i.y, cols: i.cols, rows: i.rows, selected: text[0], announced: text[1] };
    });
  await page.evaluate(() => ([...document.querySelectorAll('gridster-item')].find(e => ng.getComponent(e).item().id === 3) as HTMLElement).focus());
  const key = async (k: string) => {
    await page.keyboard.press(k);
    await page.waitForTimeout(150);
  };
  await key('Space');
  let s = await state();
  check('Space selects and grabs the item', s.selected === 'Selected: 3' && s.announced.includes('Item 3 grabbed at column 5, row 1'), s);
  await key('ArrowDown');
  await key('Space');
  s = await state();
  check('the arrow moves it and Space drops it', s.x === 4 && s.y === 1 && s.announced.includes('Item 3 dropped at column 5, row 2'), s);
  await key('Shift+Space');
  await key('ArrowDown');
  await key('Space');
  s = await state();
  check('Shift with Space resizes it', s.rows === 2 && s.announced.includes('1 columns by 2 rows'), s);
  await key('Escape');
  s = await state();
  check('Escape selects none', s.selected === 'Selected: none', s);
});
