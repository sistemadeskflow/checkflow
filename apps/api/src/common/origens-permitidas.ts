/**
 * Quem pode chamar a API pelo navegador (CORS da API e do tempo real).
 * - `WEB_ORIGIN` (pode ser uma lista separada por vírgula), ex.: http://localhost:3010
 * - a mesma tela (porta do web) aberta de outro PC da rede local: pelo nome da máquina
 *   (http://ME-00274N:3010) ou por IP privado (10.x, 172.16–31.x, 192.168.x).
 * Fora da rede local nada passa.
 */
const configuradas = () =>
  (process.env.WEB_ORIGIN ?? 'http://localhost:3010')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const portaDoWeb = () => {
  const primeira = configuradas()[0];
  try {
    return new URL(primeira).port || '80';
  } catch {
    return '3010';
  }
};

const REDE_LOCAL = /^(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9][a-z0-9-]*)$/i;

export function origemPermitida(origem: string | undefined): boolean {
  if (!origem) return true; // chamada sem navegador (curl, testes, mesmo host)
  if (configuradas().includes(origem.replace(/\/+$/, ''))) return true;
  try {
    const url = new URL(origem);
    return url.protocol === 'http:' && (url.port || '80') === portaDoWeb() && REDE_LOCAL.test(url.hostname);
  } catch {
    return false;
  }
}

/** Formato que o Nest/Express e o socket.io aceitam em `cors.origin`. */
export const corsOrigem = (origem: string | undefined, callback: (erro: Error | null, permitir?: boolean) => void) =>
  callback(null, origemPermitida(origem));
