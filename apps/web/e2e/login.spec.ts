import { test, expect } from '@playwright/test';

test('usuário entra pelo cartão + senha e chega na fila de checklists', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Administrador/ }).first().click();
  await page.locator('input[type="password"]').fill('123456');
  await page.getByRole('button', { name: /entrar/i }).click();
  await expect(page).toHaveURL(/\/fila/);
  await expect(page.getByRole('heading', { name: 'Fila de checklists' })).toBeVisible();
});

test('senha errada mostra erro e não navega', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Administrador/ }).first().click();
  await page.locator('input[type="password"]').fill('senha-errada');
  await page.getByRole('button', { name: /entrar/i }).click();
  await expect(page.getByText('Credenciais inválidas')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
