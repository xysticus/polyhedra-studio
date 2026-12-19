import { test, expect } from '@playwright/test';

test('Game: its page opens without errors, draws the egg and finds the catalogue of polyhedra', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/jeu.html');
  await expect(page.locator('#jeu-viewport canvas').first()).toBeVisible();
  // the catalogue, behind the button of the core: its categories and their pictures, once loaded
  await page.locator('#btn-core').click();
  const modal = page.locator('.poly-modal');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.poly-cat-btn').nth(1)).toBeVisible({ timeout: 15_000 });
  await expect(modal.locator('.poly-thumb-card').first()).toBeVisible();
  // choosing a core closes it
  await modal.locator('.poly-thumb-card:not(.is-selected)').first().click();
  await expect(modal).toBeHidden();
  expect(errors).toEqual([]);
});
