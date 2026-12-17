import { test, expect } from '@playwright/test';

test('Game: its page opens, finds the catalogue and leads back to the studio', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/jeu.html');
  await expect(page.locator('#jeu-status')).toContainText('507');
  await page.getByRole('link', { name: 'Polyhedra Studio' }).click();
  await expect(page.locator('#viewport canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
