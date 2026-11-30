import { promises as fs } from 'fs';
import * as path from 'path';

const LIMITE_MS = 3000;
const SEPARADOR = /[\s_.-]/;

const ehPasta = async (p: string) => {
  try {
    return (await fs.stat(p)).isDirectory();
  } catch {
    return false;
  }
};

/** Pasta irmã cujo nome começa com `nome` seguido de _ - . ou espaço (a mais recente, se várias). */
async function pastaQueComecaCom(base: string, nome: string): Promise<string | null> {
  const alvo = nome.toLowerCase();
  const entradas = await fs.readdir(base, { withFileTypes: true });
  const candidatas = entradas
    .filter((e) => e.isDirectory() && e.name.toLowerCase().startsWith(alvo) && (e.name.length === alvo.length || SEPARADOR.test(e.name[alvo.length])))
    .map((e) => path.win32.join(base, e.name));
  if (candidatas.length <= 1) return candidatas[0] ?? null;
  const comData = await Promise.all(candidatas.map(async (c) => ({ c, t: (await fs.stat(c)).mtimeMs })));
  return comData.sort((a, b) => b.t - a.t)[0].c;
}

/**
 * O Prinergy (e afins) cria a pasta do trabalho como "OP_DESCRICAO" — ex.: Jobs\P26657_CATALOGO INPOL —
 * e isso pode estar em qualquer trecho do caminho (Jobs\P26657\UserDefinedFolders\...).
 * Percorre o caminho trecho a trecho: o que não existir com o nome exato vira a pasta irmã que
 * começa com ele. Sem acesso à rede, demora (> 3 s) ou algum trecho sem correspondente: devolve
 * o endereço como veio. (Mesma regra do abridor de pastas, public/ferramentas.)
 */
export async function resolverPastaReal(caminho: string, limiteMs = LIMITE_MS): Promise<string> {
  const semBarra = caminho.replace(/[\\/]+$/, '');
  const { root } = path.win32.parse(semBarra);
  if (!root) return caminho;
  const trechos = semBarra.slice(root.length).split(/[\\/]+/).filter(Boolean);

  const procurar = async () => {
    if (await ehPasta(semBarra)) return semBarra;
    let atual = root;
    if (!(await ehPasta(atual))) return caminho;
    for (const trecho of trechos) {
      const proximo = path.win32.join(atual, trecho);
      if (await ehPasta(proximo)) {
        atual = proximo;
        continue;
      }
      const achada = await pastaQueComecaCom(atual, trecho);
      if (!achada) return caminho;
      atual = achada;
    }
    return atual;
  };

  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([procurar(), new Promise<string>((resolve) => (timer = setTimeout(() => resolve(caminho), limiteMs)))]);
  } catch {
    return caminho;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
