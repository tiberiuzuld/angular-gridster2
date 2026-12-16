import { test } from '@playwright/test';
import { check } from './helpers';

test('every demo page loads without errors (dependency update, merged PRs)', async ({ page }) => {
  const routes = [
    '',
    'api',
    'compact',
    'displayGrid',
    'drag',
    'dynamicWidgets',
    'emptyCell',
    'gridEvents',
    'gridMargins',
    'gridSizes',
    'gridTypes',
    'items',
    'trackBy',
    'push',
    'resize',
    'swap',
    'multiLayer',
    'misc',
    'rtl'
  ];
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|fonts\.g|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200));
  });
  const empty: string[] = [];
  for (const route of routes) {
    await page.goto(route, { waitUntil: 'load' });
    try {
      await page.waitForSelector('gridster-item', { timeout: 5000 });
      await page.waitForTimeout(300);
      const visible = await page.evaluate(
        () => [...document.querySelectorAll('gridster-item')].filter(e => e.getBoundingClientRect().width > 0).length
      );
      if (!visible) empty.push(route || 'home');
    } catch {
      empty.push(route || 'home');
    }
  }
  check('all demo pages render items', !empty.length, empty);
  check('no errors on any demo page', !errors.length, errors.slice(0, 5));
});
