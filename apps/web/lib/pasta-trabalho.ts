/**
 * Endereços de rede montados a partir das pastas-base de Configurações › Geral.
 * (Cópia de apps/api/src/modules/checklists/dominio/pasta-trabalho.ts — mudou lá, muda aqui.)
 *
 * Trabalho (OP):
 *   base `\\srv\Jobs`           + OP P26657 → `\\srv\Jobs\P26657`
 *   base `\\srv\Jobs\{op}\arte` + OP P26657 → `\\srv\Jobs\P26657\arte`
 *
 * Alteração do cliente (REVn):
 *   sem base                     → pasta da OP + `\REV2`
 *   base `\\srv\Alteracoes`      → `\\srv\Alteracoes\P26657\REV2`
 *   base `\\srv\Alt\{op}`        → `\\srv\Alt\P26657\REV2`
 *   base `\\srv\Alt\{op}_R{rev}` → `\\srv\Alt\P26657_R2`
 */
const juntar = (pasta: string, parte: string) => `${pasta.replace(/[\\/]+$/, '')}\\${parte}`;

export function montarPastaTrabalho(base: string | null | undefined, op: string): string {
  const modelo = base?.trim();
  const numero = op.trim();
  if (!modelo || !numero) return '';
  if (/\{op\}/i.test(modelo)) return modelo.replace(/\{op\}/gi, numero);
  return juntar(modelo, numero);
}

const semBarraFinal = (p: string) => p.trim().replace(/[\\/]+$/, '');

/**
 * Nome que o `{op}` assume. Se o modelo é "pasta dos trabalhos\{op}\…" e a pasta da OP fica
 * nessa mesma pasta, usa o nome REAL dela (Prinergy: "P26657_CATALOGO INPOL"), não só o nº.
 */
function nomeDoOp(modelo: string, numero: string, pastaDaOp: string): string {
  const daOp = semBarraFinal(pastaDaOp);
  const corte = Math.max(daOp.lastIndexOf('\\'), daOp.lastIndexOf('/'));
  if (corte < 0) return numero;
  const paiDaOp = daOp.slice(0, corte);
  const nomePastaOp = daOp.slice(corte + 1);
  const antesDoOp = semBarraFinal(modelo.slice(0, modelo.search(/\{op\}/i)));
  const comecaComOp = nomePastaOp.toLowerCase().startsWith(numero.toLowerCase());
  return comecaComOp && antesDoOp.toLowerCase() === paiDaOp.toLowerCase() ? nomePastaOp : numero;
}

export function montarPastaAlteracao(base: string | null | undefined, op: string, rev: number, pastaDaOp: string): string {
  const modelo = base?.trim();
  const numero = op.trim();
  if (!modelo) return pastaDaOp.trim() ? juntar(pastaDaOp.trim(), `REV${rev}`) : '';
  const temOp = /\{op\}/i.test(modelo);
  const temRev = /\{rev\}/i.test(modelo);
  const nome = temOp ? nomeDoOp(modelo, numero, pastaDaOp) : numero;
  let pasta = modelo.replace(/\{op\}/gi, nome).replace(/\{rev\}/gi, String(rev));
  if (!temOp) pasta = juntar(pasta, numero);
  if (!temRev) pasta = juntar(pasta, `REV${rev}`);
  return pasta;
}
