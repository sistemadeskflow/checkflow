import { test as setup } from '@playwright/test';
import { ADMIN_CREDENTIALS } from './helpers/api';
import { ensureLoggedIn } from './helpers/session';

setup('autentica como admin', async () => {
  await ensureLoggedIn('e2e/.auth/admin.json', ADMIN_CREDENTIALS);
});
