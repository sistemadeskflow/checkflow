import fs from 'node:fs';
import { request as pwRequest } from '@playwright/test';
import { API_URL } from './api';

/** Loga só se precisar — reaproveita um `storageState` já salvo em disco enquanto o
 * cookie ainda vale (JWT dura 8h, ver `AuthController`), em vez de logar de novo em toda
 * execução de `npx playwright test`. `POST /auth/login` tem rate limit apertado de
 * propósito (5/min por IP, ver skill `fullstack-webapp-blueprint`) e esse limite é
 * compartilhado com qualquer login manual feito na mesma máquina — reduzir quantas vezes
 * os testes precisam logar de fato é a correção estrutural, não só esperar o throttle
 * passar. `GET /auth/me` é a sonda mais barata pra confirmar que a sessão em cache ainda
 * é válida sem gastar esse orçamento. */
export async function ensureLoggedIn(authFile: string, credentials: { email: string; password: string }) {
  if (fs.existsSync(authFile)) {
    const probe = await pwRequest.newContext({ storageState: authFile });
    const stillValid = (await probe.get(`${API_URL}/auth/me`)).ok();
    await probe.dispose();
    if (stillValid) return;
  }

  const fresh = await pwRequest.newContext();
  const res = await fresh.post(`${API_URL}/auth/login`, { data: credentials });
  if (!res.ok()) {
    const status = res.status();
    await fresh.dispose();
    throw new Error(
      status === 429
        ? `Login falhou (429) pra ${credentials.email} — rate limit de /auth/login (5/min por IP) esgotado, provavelmente por outros logins manuais feitos na mesma máquina. Espere ~1min sem NENHUMA tentativa de login (nem retry) antes de rodar de novo.`
        : `Login falhou (${status}) pra ${credentials.email} — confirme que a API está rodando em ${API_URL} e o seed foi aplicado.`,
    );
  }
  await fresh.storageState({ path: authFile });
  await fresh.dispose();
}
