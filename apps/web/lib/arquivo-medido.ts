import type { EditableElement, FichaEdicao } from '@/components/checklist/FichaTecnicaForm';
import type { TipoElemento } from './types';

/** Medição de um arquivo do trabalho (PitStop ou Preflight+ do Prinergy) — ver API arquivo-medido. */
export type AcabamentoArquivo = 'VERNIZ' | 'HOT_STAMPING' | 'FACA' | 'RELEVO';
export interface ArquivoMedido {
  id: string;
  fonte: 'PITSTOP' | 'PREFLIGHT';
  nome: string;
  componente: string | null;
  produto: string | null;
  medidoEm: string | null;
  paginas: number;
  larguraMm: number | null;
  alturaMm: number | null;
  paginasForaDoFormato: number;
  sangriaMm: number | null;
  coresFrente: string[];
  coresVerso: string[];
  paginasColoridas: number | null;
  paginasPb: number | null;
  /** páginas só preto na numeração do trabalho; null = contadas mas sem saber quais */
  paginasSoPreto?: number[] | null;
  resumoCores: string;
  acabamentos: AcabamentoArquivo[];
  avisos: string[];
  sugestao: string | null;
  tipoSugerido: TipoElemento;
}
/** Páginas "1,2,3,7" → "1-3, 7". */
export function faixas(paginas: number[]): string {
  const ord = [...new Set(paginas)].sort((a, b) => a - b);
  const partes: string[] = [];
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1] === ord[j] + 1) j++;
    partes.push(j > i ? `${ord[i]}-${ord[j]}` : String(ord[i]));
    i = j + 1;
  }
  return partes.join(', ');
}

/** " (págs. 6, 41)" — quais páginas do elemento são só preto, quando a medição diz. */
export function quaisSoPreto(arquivos: ArquivoMedido[]): string {
  const comPb = arquivos.filter((a) => (a.paginasPb ?? 0) > 0);
  const conhecidas = comPb.flatMap((a) => a.paginasSoPreto ?? []);
  if (!conhecidas.length) return '';
  const semSaber = comPb.filter((a) => !a.paginasSoPreto).reduce((s, a) => s + (a.paginasPb ?? 0), 0);
  const lista = `${conhecidas.length > 1 ? 'págs.' : 'pág.'} ${faixas(conhecidas)}`;
  return ` (${lista}${semSaber ? `; mais ${semSaber} sem identificar` : ''})`;
}

/** Arquivos com a mesma sugestão (ou ambos sem) e o mesmo formato — uma linha só na janela. */
export interface GrupoArquivos {
  chave: string;
  /** elemento sugerido; null = grupo "não usar" (reserva do Preflight+, camadas…) */
  sugestao: string | null;
  arquivos: ArquivoMedido[];
  paginas: number;
  larguraMm: number | null;
  alturaMm: number | null;
}

/** Nº da 1ª página no nome (ordem natural "pag_2" < "pag_10"); sem número vai para o fim. */
function primeiraPagina(nome: string) {
  const achados = [...nome.matchAll(/(?:^|[^a-z])(?:pag(?:ina)?s?[\s._-]*|pg[\s._-]*|p[\s._-]+)(\d{1,4})/gi)];
  return achados.length ? Number(achados[achados.length - 1][1]) : 1e9;
}

/**
 * Junta os arquivos de páginas soltas (jornal em 33 PDFs, catálogo por caderno…) numa linha por
 * elemento + formato + fonte, para escolher o elemento uma vez só. Arquivo sozinho fica sozinho.
 */
export function agruparArquivos(arquivos: ArquivoMedido[]): GrupoArquivos[] {
  const grupos = new Map<string, GrupoArquivos>();
  for (const a of arquivos) {
    const formato = a.larguraMm ? `${a.larguraMm}x${a.alturaMm}` : '-';
    // sugeridos juntam entre fontes (pág. que o PitStop não mediu, coberta pelo Preflight+);
    // os sem sugestão ficam separados por fonte (a reserva do Preflight+ não se mistura)
    const chave = a.sugestao ? `S:${a.sugestao.toLowerCase()}|${formato}` : `N:${a.fonte}|${formato}`;
    const g = grupos.get(chave) ?? { chave, sugestao: a.sugestao, arquivos: [], paginas: 0, larguraMm: a.larguraMm, alturaMm: a.alturaMm };
    g.arquivos.push(a);
    g.paginas += a.paginas;
    grupos.set(chave, g);
  }
  for (const g of grupos.values()) g.arquivos.sort((x, y) => primeiraPagina(x.nome) - primeiraPagina(y.nome) || x.nome.localeCompare(y.nome, 'pt-BR', { numeric: true }));
  // sugeridos primeiro, na ordem em que apareceram
  return [...grupos.values()].sort((x, y) => Number(!x.sugestao) - Number(!y.sugestao));
}

const MULTIPLO_4 = /múltiplo de 4/i;
/**
 * Avisos do grupo sem repetição ("3× Sangria…"). Em páginas soltas o PitStop avisa "1 página, não é
 * múltiplo de 4" em cada arquivo — no grupo vale o total.
 */
export function avisosDoGrupo(g: GrupoArquivos): string[] {
  const contagem = new Map<string, number>();
  for (const a of g.arquivos) for (const x of new Set(a.avisos)) if (!(g.arquivos.length > 1 && MULTIPLO_4.test(x))) contagem.set(x, (contagem.get(x) ?? 0) + 1);
  const avisos = [...contagem].map(([x, n]) => (n > 1 ? `${n}× ${x}` : x));
  if (g.arquivos.length > 1 && g.sugestao && /miolo/i.test(g.sugestao) && g.paginas % 4) avisos.unshift(`Total de ${g.paginas} páginas não é múltiplo de 4`);
  return avisos;
}

/** Arquivo que entrou no PitStop mas ainda não foi medido. */
export interface PendentePitStop {
  nome: string;
  componente: string | null;
  produto: string | null;
  motivo: string;
  /** relatório do Preflight+ que entrou no lugar; null = ficou de fora da soma */
  cobertoPor: string | null;
}

export interface LeituraArquivo {
  pasta: string;
  arquivos: ArquivoMedido[];
  pendentes: PendentePitStop[];
  erros: string[];
}

export const ROTULO_ACABAMENTO: Record<AcabamentoArquivo, string> = {
  VERNIZ: 'Verniz',
  HOT_STAMPING: 'Hot stamping',
  FACA: 'Faca especial',
  RELEVO: 'Relevo',
};
export const FONTE: Record<ArquivoMedido['fonte'], string> = { PITSTOP: 'PitStop', PREFLIGHT: 'Preflight+' };
/** opção "só acabamento": o arquivo (ex.: P26924-VERNIZ) não é elemento, só marca o acabamento */
export const SO_ACABAMENTO = '__acabamento__';
/** Elemento escolhido por padrão: a sugestão da API; arquivo de acabamento (verniz, hot…) marca só o acabamento. */
export const escolhaPadrao = (a: ArquivoMedido) =>
  a.sugestao ?? (a.acabamentos.length && /verniz|hot|faca|relevo/i.test(a.nome) && !/^REV\d/i.test(a.nome) ? SO_ACABAMENTO : '');

export const ELEMENTOS_PADRAO = ['Capa', 'Miolo', 'Guardas', 'Revestimento', 'Sobrecapa', 'Marcador'];

const CMYK = ['Ciano', 'Magenta', 'Amarelo', 'Preto'];
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const uniao = (listas: string[][]) => {
  const todas = [...new Set(listas.flat())];
  return todas.sort((a, b) => (CMYK.indexOf(a) + 1 || 99) - (CMYK.indexOf(b) + 1 || 99) || a.localeCompare(b));
};

let seq = 0;
const novaChave = () => `arquivo-${Date.now()}-${++seq}`;

/** Cores especiais (fora do CMYK) usadas nos arquivos escolhidos — precisam existir no Banco Mestre. */
export function coresUsadas(escolhas: { arquivo: ArquivoMedido }[]) {
  return uniao(escolhas.map(({ arquivo: a }) => [...a.coresFrente, ...a.coresVerso]));
}

/**
 * Aplica os arquivos escolhidos na ficha em edição (não salva nada). Cada elemento recebe a
 * soma das páginas, o formato do arquivo com mais páginas e a união das cores; a ficha recebe
 * formato fechado e total de páginas do miolo, sangria e os acabamentos achados nos arquivos.
 * Devolve a ficha nova e a lista do que foi preenchido (para mostrar e poder revisar).
 */
export function aplicarMedicao(
  ficha: FichaEdicao,
  escolhas: { arquivo: ArquivoMedido; elemento: string }[],
  idDaCor: (nome: string) => string | undefined,
): { ficha: FichaEdicao; preenchidos: string[] } {
  const grupos = new Map<string, ArquivoMedido[]>();
  for (const { arquivo, elemento } of escolhas) {
    const nome = elemento.trim();
    if (!nome || nome === SO_ACABAMENTO) continue;
    const chave = [...grupos.keys()].find((k) => igual(k, nome)) ?? nome;
    grupos.set(chave, [...(grupos.get(chave) ?? []), arquivo]);
  }
  if (grupos.size === 0 && !escolhas.some((e) => e.elemento === SO_ACABAMENTO)) return { ficha, preenchidos: [] };

  const ids = (nomes: string[]) => nomes.map(idDaCor).filter((id): id is string => !!id);
  const preenchidos: string[] = [];
  const data = { ...ficha.data };
  const elements: EditableElement[] = [...ficha.elements];

  const resumoGrupos = [...grupos.entries()].map(([nome, arquivos]) => {
    const principal = [...arquivos].sort((a, b) => b.paginas - a.paginas)[0];
    const paginas = arquivos.reduce((s, a) => s + a.paginas, 0);
    const tipo: TipoElemento = arquivos.some((a) => a.tipoSugerido === 'CADERNO') || paginas > 4 ? 'CADERNO' : 'FOLHA';
    const sangrias = arquivos.map((a) => a.sangriaMm).filter((s): s is number => s !== null);
    const coloridas = arquivos.reduce((s, a) => s + (a.paginasColoridas ?? 0), 0);
    const pb = arquivos.reduce((s, a) => s + (a.paginasPb ?? 0), 0);
    return {
      nome,
      tipo,
      paginas,
      larguraMm: principal.larguraMm,
      alturaMm: principal.alturaMm,
      sangriaMm: sangrias.length ? Math.min(...sangrias) : null,
      frente: uniao(arquivos.map((a) => a.coresFrente)),
      verso: uniao(arquivos.map((a) => a.coresVerso)),
      misto: coloridas > 0 && pb > 0 ? `${coloridas} páginas coloridas, ${pb} só preto${quaisSoPreto(arquivos)}` : null,
    };
  });

  // miolo (ou o caderno com mais páginas) dá o formato fechado e o total de páginas
  const cadernos = resumoGrupos.filter((g) => g.tipo === 'CADERNO');
  const miolo = cadernos.find((g) => /miolo/i.test(g.nome)) ?? [...cadernos].sort((a, b) => b.paginas - a.paginas)[0];
  if (miolo?.larguraMm && miolo.alturaMm) {
    data.formatoFechadoLarg = miolo.larguraMm;
    data.formatoFechadoAlt = miolo.alturaMm;
    preenchidos.push(`Formato fechado ${miolo.larguraMm} × ${miolo.alturaMm} mm`);
    // aberto = a folha aberta (frente + verso lado a lado): o dobro da largura, mesma altura
    data.formatoAbertoLarg = Math.round(miolo.larguraMm * 2 * 10) / 10;
    data.formatoAbertoAlt = miolo.alturaMm;
    preenchidos.push(`Formato aberto ${data.formatoAbertoLarg} × ${data.formatoAbertoAlt} mm (dobro do fechado)`);
  }
  if (cadernos.length) {
    data.paginasTotal = cadernos.reduce((s, g) => s + g.paginas, 0);
    preenchidos.push(`Total de páginas ${data.paginasTotal}`);
  }
  const sangrias = resumoGrupos.map((g) => g.sangriaMm).filter((s): s is number => s !== null && s > 0);
  if (sangrias.length) {
    data.sangriaMm = Math.min(...sangrias);
    preenchidos.push(`Sangria ${data.sangriaMm} mm`);
  }

  for (const g of resumoGrupos) {
    const i = elements.findIndex((el) => igual(el.nome, g.nome));
    const atual: EditableElement = i >= 0 ? elements[i] : { key: novaChave(), nome: g.nome, tipo: g.tipo, coresFrenteIds: [], coresVersoIds: [] };
    const patch: Partial<EditableElement> = { tipo: g.tipo, paginas: g.paginas };
    if (g.larguraMm && g.alturaMm) {
      // peça de folha bem mais larga que o miolo (capa aberta, revestimento): é o formato aberto
      const aberta = g.tipo === 'FOLHA' && !!miolo?.larguraMm && g.larguraMm > miolo.larguraMm * 1.5;
      if (aberta) Object.assign(patch, { abertoLarguraMm: g.larguraMm, abertoAlturaMm: g.alturaMm });
      else Object.assign(patch, { larguraMm: g.larguraMm, alturaMm: g.alturaMm });
    }
    if (g.sangriaMm !== null && g.sangriaMm !== data.sangriaMm) patch.sangriaMm = g.sangriaMm;
    const frente = ids(g.frente);
    const verso = ids(g.verso);
    if (frente.length || verso.length) Object.assign(patch, { coresFrenteIds: frente, coresVersoIds: verso });
    // a frase "Arquivo: …" de uma leitura anterior é trocada, não somada; o resto do texto fica
    const semLeituraAnterior = (atual.observacao ?? '')
      .split(' · ')
      .filter((parte) => !/^Arquivo: \d+ páginas coloridas, \d+ só preto/.test(parte.trim()))
      .join(' · ');
    const observacao = [semLeituraAnterior, g.misto && `Arquivo: ${g.misto}`].filter(Boolean).join(' · ');
    if (observacao !== (atual.observacao ?? '')) patch.observacao = observacao;
    const novo = { ...atual, ...patch };
    if (i >= 0) elements[i] = novo;
    else elements.push(novo);
    preenchidos.push(`${g.nome}: ${g.paginas} pág.${g.larguraMm ? `, ${g.larguraMm} × ${g.alturaMm} mm` : ''}, ${g.frente.length}x${g.verso.length} cores${i < 0 ? ' (elemento novo)' : ''}`);
  }

  // acabamentos e cores especiais achados nos arquivos
  const acabamentos = new Set(escolhas.filter((e) => e.elemento.trim()).flatMap((e) => e.arquivo.acabamentos));
  const marcar = (chave: 'verniz' | 'hotStamping' | 'pantone', rotulo: string) => {
    if (data[chave]) return;
    data[chave] = true;
    preenchidos.push(rotulo);
  };
  if (acabamentos.has('VERNIZ')) marcar('verniz', 'Verniz');
  if (acabamentos.has('HOT_STAMPING')) marcar('hotStamping', 'Hot stamping');
  if (acabamentos.has('FACA') && data.facaEspecial !== 'SIM') {
    data.facaEspecial = 'SIM';
    preenchidos.push('Faca especial');
  }
  if (acabamentos.has('RELEVO')) preenchidos.push('Relevo no arquivo — escolha o tipo em Acabamentos');
  if (resumoGrupos.some((g) => [...g.frente, ...g.verso].some((c) => !CMYK.includes(c)))) marcar('pantone', 'Pantone');

  return { ficha: { data, elements }, preenchidos };
}
