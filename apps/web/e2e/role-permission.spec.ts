import { test, expect, type BrowserContext } from '@playwright/test';
import { API_URL, PCP_CREDENTIALS } from './helpers/api';
import { loginContext } from './helpers/auth';

// A UI escondida é conveniência — quem barra de verdade é o backend (@Roles). Os testes
// provam as duas camadas.
let pcpContext: BrowserContext;

test.beforeAll(async ({ browser }) => {
  pcpContext = await loginContext(browser, PCP_CREDENTIALS, 'pcp');
});

test.afterAll(async () => {
  await pcpContext.close();
});

test('usuário comum não vê as configurações no menu', async () => {
  const page = await pcpContext.newPage();
  await page.goto('/fila');
  await expect(page.getByRole('link', { name: 'Fila de checklists' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fluxo entre setores' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Usuários' })).toHaveCount(0);
  await page.close();
});

test('usuário comum não altera o fluxo nem modelos pela API (403)', async () => {
  const acao = await pcpContext.request.post(`${API_URL}/fluxo/acoes`, {
    data: { nome: 'Burlar', setorOrigemId: '00000000-0000-4000-8000-000000000000', statusOrigem: ['ABERTA'], efeito: 'RESOLVER' },
  });
  expect(acao.status()).toBe(403);
  const users = await pcpContext.request.post(`${API_URL}/users`, { data: {} });
  expect(users.status()).toBe(403);
});
