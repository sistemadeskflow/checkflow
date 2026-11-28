import type { APIRequestContext } from '@playwright/test';

export const API_URL = 'http://localhost:3011/api';

// usuários do seed (apps/api/prisma/seed.ts)
const senha = '123456';
export const ADMIN_CREDENTIALS = { email: 'admin@checklist.local', password: senha };
export const RECEPCAO_CREDENTIALS = { email: 'recepcao@checklist.local', password: senha };
export const PRE_CREDENTIALS = { email: 'preimpressao@checklist.local', password: senha };
export const PCP_CREDENTIALS = { email: 'pcp@checklist.local', password: senha };
export const COMERCIAL_CREDENTIALS = { email: 'comercial@checklist.local', password: senha };
export const ORCAMENTO_CREDENTIALS = { email: 'orcamento@checklist.local', password: senha };

export const CLIENTE_SEED = 'Cliente Exemplo';

async function json<T>(res: { ok: () => boolean; status: () => number; json: () => Promise<unknown>; text: () => Promise<string> }): Promise<T> {
  if (!res.ok()) throw new Error(`Requisição falhou (${res.status()}): ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** Abre uma OP pela API (atalho para specs que não testam a recepção em si). */
export async function abrirOp(request: APIRequestContext, referencia: string) {
  const clientes = await json<{ id: string; name: string }[]>(await request.get(`${API_URL}/clients?activeOnly=true`));
  const cliente = clientes.find((c) => c.name === CLIENTE_SEED);
  if (!cliente) throw new Error('Cliente do seed não encontrado — rode `npx prisma db seed` em apps/api');
  return json<{ id: string; referencia: string }>(
    await request.post(`${API_URL}/checklists`, { data: { referencia, clientId: cliente.id, enderecoRede: `\\\\srv\\trabalhos\\${referencia}` } }),
  );
}
