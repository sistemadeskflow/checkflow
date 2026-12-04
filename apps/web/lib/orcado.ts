import type { FichaEdicao } from '@/components/checklist/FichaTecnicaForm';

/** Orçado lido do JDF do Metrics — espelha `OrcadoJdf` da API (dominio/jdf.ts). */
export type TipoParteOrcada = 'CAPA' | 'MIOLO' | 'GUARDA' | 'OUTRO';

export interface ParteOrcada {
  nome: string;
  tipo: TipoParteOrcada;
  paginas: number;
  cadernos: number;
  coresFrente: string[];
  coresVerso: string[];
  vernizes: string[];
  papel: string | null;
  gramatura: number | null;
  impressao: string | null;
  /** formato refilado da parte (no revestimento de capa dura: o papelão); leituras antigas não têm */
  formato?: { larguraMm: number; alturaMm: number } | null;
}

export interface OrcadoJdf {
  op: string;
  trabalho: string | null;
  /** certificado FSC (vem do nome do trabalho no Metrics); leituras antigas não têm o campo */
  fsc?: boolean;
  cliente: string | null;
  clienteCodigo: string | null;
  contato: { nome: string; telefone: string | null } | null;
  prazo: string | null;
  tiragem: number | null;
  formatoFechado: { larguraMm: number; alturaMm: number } | null;
  encadernacao: string | null;
  lombadaMm: number | null;
  partes: ParteOrcada[];
  geradoEm: string | null;
}

/** OP FSC? Usa o campo do JDF; leitura antiga (sem o campo) decide pelo nome do trabalho. */
export const opFsc = (orcado: OrcadoJdf) => orcado.fsc ?? /(^|[^A-Z0-9])FSC([^A-Z0-9]|$)/i.test(orcado.trabalho ?? '');

export interface OrcadoDaOp {
  orcado: OrcadoJdf | null;
  lidoEm: string | null;
  pasta: string;
}

/** OK = confere · DIVERGE = diferente do orçado · FALTA = ficha sem o dado · INFO = só informativo */
export type Situacao = 'OK' | 'DIVERGE' | 'FALTA' | 'INFO';

export interface LinhaComparacao {
  campo: string;
  orcado: string;
  ficha: string;
  situacao: Situacao;
}

export const ENCADERNACAO_JDF: Record<string, string> = {
  HardCover: 'Capa dura',
  SoftCover: 'Brochura / lombada quadrada',
  SaddleStitch: 'Canoa (grampo)',
  LooseBinding: 'Solto',
  RingBinding: 'Espiral / wire-o',
  EdgeGluing: 'Colado',
};

/** palavras do Banco Mestre que valem como a encadernação do JDF */
const ENCADERNACAO_EQUIVALENTE: Record<string, string[]> = {
  HardCover: ['capa dura'],
  SoftCover: ['lombada quadrada', 'brochura', 'costurad', 'hotmelt', 'pur'],
  SaddleStitch: ['canoa', 'grampo'],
  RingBinding: ['espiral', 'wire'],
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const PADRAO_TIPO: Record<TipoParteOrcada, RegExp | null> = {
  CAPA: /capa|revestimento/,
  MIOLO: /miolo|cad/,
  GUARDA: /guarda/,
  OUTRO: null,
};

function descreverCores(frente: string[], verso: string[]) {
  const lista = (c: string[]) => (c.length ? c.join(', ') : '—');
  return `${frente.length}×${verso.length} · frente: ${lista(frente)} · verso: ${lista(verso)}`;
}

const mesmoConjunto = (a: string[], b: string[]) => {
  const na = new Set(a.map(norm));
  const nb = new Set(b.map(norm));
  return na.size === nb.size && [...na].every((x) => nb.has(x));
};

/** O miolo vem em várias partes no Metrics ("Cad 1", "Cad 2e3", "Miolo." …): na ficha é um só. */
function agruparPartes(partes: ParteOrcada[]): ParteOrcada[] {
  const miolos = partes.filter((p) => p.tipo === 'MIOLO');
  if (miolos.length <= 1) return partes;
  const unicos = (l: string[]) => [...new Set(l)];
  const miolo: ParteOrcada = {
    ...miolos[0],
    nome: 'Miolo',
    paginas: miolos.reduce((s, p) => s + p.paginas, 0),
    cadernos: miolos.reduce((s, p) => s + p.cadernos, 0),
    coresFrente: unicos(miolos.flatMap((p) => p.coresFrente)),
    coresVerso: unicos(miolos.flatMap((p) => p.coresVerso)),
    vernizes: unicos(miolos.flatMap((p) => p.vernizes)),
    papel: unicos(miolos.map((p) => p.papel ?? '').filter(Boolean)).join(' / ') || null,
  };
  const resto = partes.filter((p) => p.tipo !== 'MIOLO');
  const idx = partes.findIndex((p) => p.tipo === 'MIOLO');
  resto.splice(Math.min(idx, resto.length), 0, miolo);
  return resto;
}

/**
 * Cruza o orçado (JDF) com a ficha técnica. `nomes` traduz os ids do Banco Mestre (cores,
 * encadernação, verniz) para nome.
 */
export function compararComFicha(orcado: OrcadoJdf, ficha: FichaEdicao | null, clienteNome: string, nomes: Map<string, string>): LinhaComparacao[] {
  const linhas: LinhaComparacao[] = [];
  const d = ficha?.data ?? {};
  const add = (campo: string, o: string, f: string, situacao: Situacao) => linhas.push({ campo, orcado: o, ficha: f, situacao });

  // Cliente — "globo" confere com "EDITORA GLOBO S.A."
  if (orcado.cliente) {
    const a = norm(orcado.cliente);
    const b = norm(clienteNome);
    add('Cliente', orcado.cliente, clienteNome || '—', b && (a.includes(b) || b.includes(a)) ? 'OK' : 'DIVERGE');
  }

  // Formato fechado (tolerância de 1 mm)
  if (orcado.formatoFechado) {
    const { larguraMm: l, alturaMm: a } = orcado.formatoFechado;
    const fl = d.formatoFechadoLarg;
    const fa = d.formatoFechadoAlt;
    const perto = (x: number, y: number) => Math.abs(x - y) <= 1;
    add('Formato fechado', `${l} × ${a} mm`, fl && fa ? `${fl} × ${fa} mm` : '—', !fl || !fa ? 'FALTA' : perto(fl, l) && perto(fa, a) ? 'OK' : 'DIVERGE');
  }

  // Encadernação
  if (orcado.encadernacao) {
    const nomeFicha = d.tipoEncadernacaoId ? (nomes.get(d.tipoEncadernacaoId) ?? '') : '';
    const chaves = ENCADERNACAO_EQUIVALENTE[orcado.encadernacao];
    const situacao: Situacao = !nomeFicha ? 'FALTA' : !chaves ? 'INFO' : chaves.some((k) => norm(nomeFicha).includes(k)) ? 'OK' : 'DIVERGE';
    add('Encadernação', ENCADERNACAO_JDF[orcado.encadernacao] ?? orcado.encadernacao, nomeFicha || '—', situacao);
  }

  // Total de páginas: o do miolo (ou de tudo, conforme quem preencheu)
  const partes = agruparPartes(orcado.partes);
  const totalMiolo = partes.filter((p) => p.tipo === 'MIOLO').reduce((s, p) => s + p.paginas, 0);
  const totalGeral = partes.reduce((s, p) => s + p.paginas, 0);
  if (totalGeral) {
    const ref = totalMiolo || totalGeral;
    const f = d.paginasTotal;
    add('Total de páginas', totalMiolo && totalMiolo !== totalGeral ? `${ref} (miolo) · ${totalGeral} com capa/guardas` : String(ref), f ? String(f) : '—', !f ? 'FALTA' : f === ref || f === totalGeral ? 'OK' : 'DIVERGE');
  }

  // Elementos: cada parte do orçamento × elemento da ficha
  const elementos = ficha?.elements ?? [];
  const usados = new Set<string>();
  for (const parte of partes) {
    const padrao = PADRAO_TIPO[parte.tipo];
    const el = elementos.find((e) => !usados.has(e.key) && (padrao ? padrao.test(norm(e.nome)) : norm(e.nome) === norm(parte.nome)));
    const rotulo = el && norm(el.nome) !== norm(parte.nome) ? `${parte.nome} → ${el.nome}` : parte.nome;
    if (!el) {
      add(parte.nome, `${parte.paginas}p · ${parte.coresFrente.length}×${parte.coresVerso.length}`, 'não está na ficha', 'DIVERGE');
      continue;
    }
    usados.add(el.key);

    const cadernos = parte.cadernos > 1 ? ` (${parte.cadernos} cadernos)` : '';
    // capa geralmente fica sem nº de páginas na ficha: só confere se preenchido
    add(`${rotulo}: páginas`, `${parte.paginas}${cadernos}`, el.paginas ? String(el.paginas) : '—', !el.paginas ? (parte.tipo === 'CAPA' ? 'INFO' : 'FALTA') : el.paginas === parte.paginas ? 'OK' : 'DIVERGE');

    const frente = el.coresFrenteIds.map((id) => nomes.get(id) ?? '?');
    const verso = el.coresVersoIds.map((id) => nomes.get(id) ?? '?');
    const semCoresNoJdf = !parte.coresFrente.length && !parte.coresVerso.length;
    add(
      `${rotulo}: cores`,
      semCoresNoJdf ? 'não informado no JDF' : descreverCores(parte.coresFrente, parte.coresVerso),
      frente.length || verso.length ? descreverCores(frente, verso) : '—',
      semCoresNoJdf ? 'INFO' : !frente.length && !verso.length ? 'FALTA' : mesmoConjunto(frente, parte.coresFrente) && mesmoConjunto(verso, parte.coresVerso) ? 'OK' : 'DIVERGE',
    );

    if (parte.papel) add(`${rotulo}: papel`, `${parte.papel}${parte.gramatura ? ` ${parte.gramatura} g` : ''}`, '—', 'INFO');
  }
  for (const el of elementos) {
    if (!usados.has(el.key)) add(el.nome || 'Elemento', 'não está no orçamento', `${el.paginas ?? '—'}p`, 'DIVERGE');
  }

  // Verniz: no JDF vem como cor especial da parte
  const comVerniz = partes.filter((p) => p.vernizes.length);
  const vernizOrcado = comVerniz.map((p) => `${p.vernizes.join(', ')} (${p.nome})`).join(' · ');
  const vernizFicha = d.verniz ? [d.tipoVernizId ? nomes.get(d.tipoVernizId) : 'Sim', d.vernizLocal].filter(Boolean).join(' · ') : 'Não';
  if (comVerniz.length || d.verniz) add('Verniz', vernizOrcado || 'Não', vernizFicha, !!comVerniz.length === !!d.verniz ? 'OK' : 'DIVERGE');

  return linhas;
}
