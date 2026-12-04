/**
 * Endereço da API. `NEXT_PUBLIC_API_URL` costuma apontar para `localhost` — o que só funciona
 * nesta máquina. Aberta de outro PC (http://ME-00274N:3010 ou http://192.168.1.193:3010), a
 * tela troca `localhost` pelo mesmo nome/IP pelo qual foi aberta, mantendo a porta da API.
 */
const CONFIGURADA = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3011/api';
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function enderecoApi(): string {
  if (typeof window === 'undefined') return CONFIGURADA;
  try {
    const url = new URL(CONFIGURADA);
    const daPagina = window.location.hostname;
    if (LOCAL.has(url.hostname) && !LOCAL.has(daPagina)) url.hostname = daPagina;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return CONFIGURADA;
  }
}
