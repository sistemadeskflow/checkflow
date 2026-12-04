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
  resumoCores: string;
  acabamentos: AcabamentoArquivo[];
  avisos: string[];
  sugestao: string | null;
  tipoSugerido: TipoElemento;
}
export interface LeituraArquivo {
  pasta: string;
  arquivos: ArquivoMedido[];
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
      misto: coloridas > 0 && pb > 0 ? `${coloridas} páginas coloridas, ${pb} só preto` : null,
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
    if (g.misto && !atual.observacao?.includes(g.misto)) patch.observacao = [atual.observacao, `Arquivo: ${g.misto}`].filter(Boolean).join(' · ');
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
