import * as path from 'path';
import { montarPastaAlteracao } from '../../checklists/dominio/pasta-trabalho';

/**
 * "Criar pasta" no registro da alteração: a pasta nova vai SEMPRE dentro da pasta das revisões da
 * OP (Configurações › Geral) — a tela só manda o nome, nunca o caminho.
 */

// eslint-disable-next-line no-control-regex -- de propósito: caractere de controle não entra em nome de pasta
const PROIBIDOS = /[\\/:*?"<>|\x00-\x1f]/;
const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** Nome de pasta válido no Windows, ou a mensagem do problema. */
export function validarNomePasta(nome: string): { nome: string } | { erro: string } {
  const limpo = nome.trim().replace(/\s+/g, ' ');
  if (!limpo) return { erro: 'Digite o nome da pasta' };
  if (limpo.length > 80) return { erro: 'Nome da pasta com mais de 80 caracteres' };
  if (PROIBIDOS.test(limpo)) return { erro: 'O nome da pasta não pode ter \\ / : * ? " < > |' };
  if (/^\.+$/.test(limpo) || /[. ]$/.test(limpo)) return { erro: 'O nome da pasta não pode terminar com ponto' };
  if (RESERVADOS.test(limpo)) return { erro: `"${limpo}" é um nome reservado do Windows` };
  return { nome: limpo };
}

/**
 * Nome do arquivo enviado, seguro para gravar: só o nome (sem caminho que o navegador mande),
 * caracteres proibidos no Windows viram "_", até 180 caracteres mantendo a extensão.
 */
export function limparNomeArquivo(original: string): string {
  const base = original.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex -- de propósito: troca caractere de controle por "_"
  let nome = base.replace(/[:*?"<>|\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '');
  if (!nome || /^\.+$/.test(nome)) nome = 'arquivo';
  if (RESERVADOS.test(nome)) nome = `_${nome}`;
  if (nome.length > 180) {
    const ext = path.win32.extname(nome).slice(0, 20);
    nome = nome.slice(0, 180 - ext.length) + ext;
  }
  return nome;
}

/** "arte.pdf" já existe → "arte (2).pdf", "arte (3).pdf"… — nunca sobrescreve o que está na pasta. */
export function nomeAlternativo(nome: string, tentativa: number): string {
  if (tentativa <= 1) return nome;
  const ext = path.win32.extname(nome);
  return `${nome.slice(0, nome.length - ext.length)} (${tentativa})${ext}`;
}

/** no lugar do nº da REV — "<" não existe em nome de pasta, então não confunde com o caminho */
const MARCA = '<rev>';

/**
 * Pasta onde ficam as revisões da OP: o modelo de Configurações › Geral até o trecho da REV.
 *   `…\{op}\UserDefinedFolders\Originais_cliente` → `…\P26767_X\UserDefinedFolders\Originais_cliente`
 *   sem modelo → a pasta da OP;  `\\srv\Alt\{op}_R{rev}` → `\\srv\Alt`
 */
export function pastaDasRevisoes(modelo: string | null | undefined, op: string, pastaDaOp: string): string {
  // monta com uma marca no lugar do nº e corta no primeiro trecho que a contém
  const comMarca = montarPastaAlteracao(modelo, op, MARCA, pastaDaOp);
  if (!comMarca) return '';
  const raiz = path.win32.parse(comMarca).root;
  const trechos = comMarca.slice(raiz.length).split(/[\\/]+/);
  const corte = trechos.findIndex((t) => t.includes(MARCA));
  // raiz de rede ("\\srv\Alt\") já traz a barra: tira a que sobrar no fim
  return (raiz + trechos.slice(0, corte < 0 ? trechos.length : corte).join('\\')).replace(/[\\/]+$/, '');
}

/** Algum trecho do caminho é a pasta da OP ("P26767" ou "P26767_JORNAL…")? */
export function temPastaDaOp(caminho: string, op: string): boolean {
  const alvo = op.trim().toLowerCase();
  if (!alvo) return false;
  return caminho
    .split(/[\\/]+/)
    .some((t) => {
      const n = t.toLowerCase();
      return n.startsWith(alvo) && (n.length === alvo.length || /[\s_.-]/.test(n[alvo.length]));
    });
}
