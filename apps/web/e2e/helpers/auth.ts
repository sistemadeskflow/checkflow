import type { Browser, BrowserContext } from '@playwright/test';
import { ensureLoggedIn } from './session';

/** `BrowserContext` já autenticado como outro usuário. `cacheKey` reaproveita a sessão salva em
 * `e2e/.auth/<cacheKey>.json` entre execuções (o login tem rate limit de 5/min por IP). */
export async function loginContext(
  browser: Browser,
  credentials: { email: string; password: string },
  cacheKey: string,
): Promise<BrowserContext> {
  const authFile = `e2e/.auth/${cacheKey}.json`;
  await ensureLoggedIn(authFile, credentials);
  return browser.newContext({ storageState: authFile });
}
