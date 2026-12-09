/**
 * Medição dos arquivos do trabalho, lida da pasta da OP no Prinergy, para pré-preencher a ficha.
 *
 * Duas fontes (a tela mostra os arquivos e quem preenche escolhe o que vai para cada elemento):
 * - PitStop (`UserDefinedFolders\PitStop\Sistema\checklist_P{n}.json`): gravado pela automação
 *   do PitStop por arquivo normalizado — componente (Miolo, Capa…), páginas, formato, páginas
 *   coloridas × PB, cores especiais, verificações e o relatório de correções.
 * - Preflight+ do Prinergy (`preflight+\*_OrigFileRep_en.xml`, relatório callas pdfToolbox):
 *   uma por PDF recebido — páginas, refile (TrimBox), sangria (BleedBox) e chapas de cada página.
 *
 * Nada aqui grava na ficha: só lê e sugere.
 */

export type FonteMedicao = 'PITSTOP' | 'PREFLIGHT';
export type TipoSugerido = 'CADERNO' | 'FOLHA';
/** acabamentos que aparecem como "cor" técnica no PDF (chapa HOT STAMP, FACA, Verniz…) */
export type AcabamentoArquivo = 'VERNIZ' | 'HOT_STAMPING' | 'FACA' | 'RELEVO';

export interface ArquivoMedido {
  /** chave estável (fonte + nome) */
  id: string;
  fonte: FonteMedicao;
  nome: string;
  /** componente informado pelo PitStop (Miolo, Capa, Outro…) */
  componente: string | null;
  /** nº do produto no PitStop (P1, P6…) */
  produto: string | null;
  /** quando foi medido (ISO, hora local) */
  medidoEm: string | null;
  paginas: number;
  /** formato refilado mais comum das páginas */
  larguraMm: number | null;
  alturaMm: number | null;
  /** páginas com refile diferente do mais comum */
  paginasForaDoFormato: number;
  sangriaMm: number | null;
  /** chapas: Ciano, Magenta, Amarelo, Preto ou o nome da cor especial */
  coresFrente: string[];
  coresVerso: string[];
  paginasColoridas: number | null;
  paginasPb: number | null;
  /**
   * Quais páginas são só preto, na numeração do trabalho (página solta "pag_06" → 6; arquivo
   * único → página do PDF). [] = nenhuma; null = o PitStop contou mas não diz quais.
   */
  paginasSoPreto: number[] | null;
  /** resumo das cores ("4x4", "misto (51 color., 1 PB)", "1x0"…) */
  resumoCores: string;
  /** acabamentos indicados por chapa técnica ou pelo nome do arquivo */
  acabamentos: AcabamentoArquivo[];
  avisos: string[];
  /** elemento da ficha sugerido (Capa, Miolo, Guardas…); null = ignorar por padrão */
  sugestao: string | null;
  tipoSugerido: TipoSugerido;
}

const PT_MM = 25.4 / 72;
const arred1 = (n: number) => Math.round(n * 10) / 10;

const CHAPAS: Record<string, string> = { cyan: 'Ciano', magenta: 'Magenta', yellow: 'Amarelo', black: 'Preto' };
const CMYK = ['Ciano', 'Magenta', 'Amarelo', 'Preto'];
const ordenarCores = (cores: Iterable<string>) =>
  [...new Set(cores)].sort((a, b) => (CMYK.indexOf(a) + 1 || 99) - (CMYK.indexOf(b) + 1 || 99) || a.localeCompare(b));
export const nomeChapa = (n: string) => CHAPAS[n.trim().toLowerCase()] ?? n.trim();

/** Chapa que não é tinta: acabamento (vira marcação na ficha) ou guia técnica (ignorada). */
const CHAPA_ACABAMENTO: [RegExp, AcabamentoArquivo][] = [
  [/hot\s*stamp|^hot$/i, 'HOT_STAMPING'],
  [/verniz|varnish|^uv\b/i, 'VERNIZ'],
  [/relevo|emboss/i, 'RELEVO'],
  [/faca|corte|cut\s*contour|die\s*line|dieline/i, 'FACA'],
];
const CHAPA_TECNICA = /dobra|fold|marca|guia|cota|lombada|registro|white\s*ink\s*guide/i;

export function acabamentoDaChapa(nome: string): AcabamentoArquivo | 'TECNICA' | null {
  for (const [padrao, acabamento] of CHAPA_ACABAMENTO) if (padrao.test(nome)) return acabamento;
  return CHAPA_TECNICA.test(nome) ? 'TECNICA' : null;
}

/** Separa tintas de acabamentos/guias técnicas. */
function separarChapas(chapas: string[], acabamentos: Set<AcabamentoArquivo>): string[] {
  return chapas.filter((c) => {
    const a = acabamentoDaChapa(c);
    if (a && a !== 'TECNICA') acabamentos.add(a);
    return a === null;
  });
}

/** "4x4" quando as cores formam CMYK/preto puros; senão lista as cores. */
function resumo(frente: string[], verso: string[]) {
  const lado = (c: string[]) => {
    if (c.length === 0) return '0';
    const especiais = c.filter((x) => !CMYK.includes(x)).length;
    const processo = c.filter((x) => CMYK.includes(x)).length;
    return especiais ? `${processo}+${especiais}` : String(processo);
  };
  return `${lado(frente)}x${lado(verso)}`;
}

// ─── Sugestão de elemento pelo nome ──────────────────────────────────────────

const REGRAS_ELEMENTO: { padrao: RegExp; nome: string | null; tipo: TipoSugerido }[] = [
  // camadas de acabamento: não são elementos da ficha
  { padrao: /verniz|hot\s*stamp|relevo|faca|corte\s*especial/i, nome: null, tipo: 'FOLHA' },
  { padrao: /sobre\s*capa|sobrecapa/i, nome: 'Sobrecapa', tipo: 'FOLHA' },
  { padrao: /revestim/i, nome: 'Revestimento', tipo: 'FOLHA' },
  { padrao: /guarda/i, nome: 'Guardas', tipo: 'FOLHA' },
  { padrao: /capa/i, nome: 'Capa', tipo: 'FOLHA' },
  { padrao: /marcador/i, nome: 'Marcador', tipo: 'FOLHA' },
  { padrao: /miolo|livro|revista|catalogo|catálogo|manual|simplex|duplex/i, nome: 'Miolo', tipo: 'CADERNO' },
];

export function sugerirElemento(nome: string, paginas: number): { sugestao: string | null; tipoSugerido: TipoSugerido } {
  for (const r of REGRAS_ELEMENTO) if (r.padrao.test(nome)) return { sugestao: r.nome, tipoSugerido: r.tipo };
  return paginas > 4 ? { sugestao: 'Miolo', tipoSugerido: 'CADERNO' } : { sugestao: null, tipoSugerido: 'FOLHA' };
}

// ─── PitStop ─────────────────────────────────────────────────────────────────

interface ItemPitStop {
  componente?: string;
  nome?: string;
  nome_final?: string;
  status?: string;
  ultimo_evento?: string;
  medicao?: {
    paginas?: number;
    formato?: [number, number];
    especiais?: string[];
    verif?: [string, string, boolean][];
    miolo?: { paginas?: number; coloridas?: number; pb?: number; vazias?: number; rotulo?: string };
    erro?: string;
  };
  relatorio?: string[];
}

/** Cores de um lado a partir do rótulo do PitStop ("4x4", "1x0", "misto"). */
function coresPitStop(rotulo: string | undefined, coloridas: number, especiais: string[]): [string[], string[]] {
  const lado = (n: string | undefined) => (n === '4' ? CMYK : n === '1' ? ['Preto'] : []);
  const m = /^(\d)\s*x\s*(\d)$/i.exec(rotulo ?? '');
  let frente: string[];
  let verso: string[];
  if (m) {
    frente = lado(m[1]);
    verso = lado(m[2]);
  } else {
    // "misto" (coloridas + PB) ou sem rótulo: o lado imprime em CMYK se houver página colorida
    frente = verso = coloridas > 0 ? CMYK : ['Preto'];
  }
  const extra = especiais.map(nomeChapa);
  return [ordenarCores([...frente, ...extra]), verso.length ? ordenarCores([...verso, ...extra]) : []];
}

/** Arquivo que entrou no PitStop mas não tem medição (ainda processando ou falhou). */
export interface PendentePitStop {
  nome: string;
  componente: string | null;
  produto: string | null;
  /** "em andamento", "erro: …" */
  motivo: string;
  /** relatório do Preflight+ usado no lugar (mesmas páginas no nome); null = ficou de fora */
  cobertoPor: string | null;
}

/**
 * Páginas indicadas no nome do arquivo, normalizadas para comparar nomes de origens diferentes:
 * "offline_#08_pag_41" e "P26767-JORNAL-p-41" → "41"; "pag_02_03" e "p-02E03" → "2,3";
 * "pag_16a20" e "p-16a20" → "16,17,18,19,20". null quando o nome não traz páginas.
 */
export function paginasDoNome(nome: string): string | null {
  const base = nome.replace(/\.pdf$/i, '');
  const re = /(?:^|[^a-z])(?:pag(?:ina)?s?[\s._-]*|pg[\s._-]*|p[\s._-]+)(\d{1,4}(?:\s*(?:a|ate|até|e|_|-|,)\s*\d{1,4})*)/gi;
  let ultimo: string | null = null;
  for (const m of base.matchAll(re)) ultimo = m[1];
  if (!ultimo) return null;
  // números e separadores alternados: "a"/"até"/"-" é intervalo; "e"/"_"/"," separa páginas soltas
  const numeros = ultimo.split(/\s*(?:ate|até|a|e|_|-|,)\s*/i).map(Number);
  const seps = [...ultimo.matchAll(/\s*(ate|até|a|e|_|-|,)\s*/gi)].map((s) => s[1].toLowerCase());
  const paginas = new Set<number>();
  numeros.forEach((n, i) => {
    if (i > 0 && ['a', 'ate', 'até', '-'].includes(seps[i - 1])) {
      for (let p = numeros[i - 1] + 1; p <= n && p - numeros[i - 1] <= 2000; p++) paginas.add(p);
    } else paginas.add(n);
  });
  return [...paginas].sort((a, b) => a - b).join(',');
}

/**
 * Número de cada página do arquivo no trabalho: as páginas do nome quando batem com a quantidade
 * ("pag_16a20" com 5 páginas → 16…20); senão 1…N (o arquivo é o trabalho inteiro).
 */
export function numeracao(nome: string, paginas: number): number[] {
  const doNome = paginasDoNome(nome)?.split(',').map(Number) ?? [];
  return doNome.length === paginas ? doNome : Array.from({ length: paginas }, (_, i) => i + 1);
}

/**
 * O PitStop só conta coloridas × PB por arquivo. Quando um arquivo misto não diz quais páginas são
 * só preto, usa as chapas por página do Preflight+ do mesmo arquivo (mesmas páginas no nome, ou a
 * mesma quantidade) — mas só se a conta de PB bater com a do PitStop, que mede a tinta de verdade.
 */
export function completarPaginasPb(pitstop: ArquivoMedido[], preflight: ArquivoMedido[]): ArquivoMedido[] {
  return pitstop.map((a) => {
    if (a.paginasSoPreto !== null || !a.paginasPb) return a;
    const chave = paginasDoNome(a.nome);
    const candidatos = preflight.filter((p) => p.paginas === a.paginas && p.paginasSoPreto?.length === a.paginasPb);
    const par = candidatos.find((p) => chave && paginasDoNome(p.nome) === chave) ?? (candidatos.length === 1 ? candidatos[0] : undefined);
    if (!par?.paginasSoPreto) return a;
    const deles = numeracao(par.nome, par.paginas);
    const nossos = numeracao(a.nome, a.paginas);
    return { ...a, paginasSoPreto: par.paginasSoPreto.map((n) => nossos[deles.indexOf(n)]).filter((n) => n !== undefined) };
  });
}

/**
 * Cobre as pendências do PitStop com o relatório do Preflight+ das mesmas páginas: a linha do
 * Preflight+ é COPIADA para o lugar do arquivo do PitStop (nome e elemento dele, entra na soma, com
 * aviso). O relatório original continua na reserva do Preflight+, que segue com todas as páginas
 * que o Prinergy mediu — tirá-lo de lá fazia o Prinergy parecer ter contado uma página a menos.
 */
export function cobrirPendentes(pendentes: PendentePitStop[], preflight: ArquivoMedido[]): { pendentes: PendentePitStop[]; substitutos: ArquivoMedido[] } {
  const porPaginas = new Map<string, ArquivoMedido[]>();
  for (const a of preflight) {
    const chave = paginasDoNome(a.nome);
    if (chave) porPaginas.set(chave, [...(porPaginas.get(chave) ?? []), a]);
  }
  const substitutos: ArquivoMedido[] = [];
  const resultado = pendentes.map((p) => {
    const chave = paginasDoNome(p.nome);
    // vários relatórios com as mesmas páginas = versões; vem do mais recente para o mais antigo
    const a = chave ? porPaginas.get(chave)?.[0] : undefined;
    if (!a) return p;
    substitutos.push({
      ...a,
      id: `PENDENTE:${p.produto ?? ''}:${p.nome}`,
      nome: p.nome,
      componente: p.componente,
      produto: p.produto,
      sugestao: p.componente && p.componente !== 'Outro' ? p.componente : sugerirElemento(p.nome, a.paginas).sugestao,
      tipoSugerido: /miolo/i.test(p.componente ?? '') ? 'CADERNO' : a.tipoSugerido,
      // a soma de coloridas × PB do elemento não pode perder a página (folha do Preflight+ não conta)
      paginasPb: a.paginasSoPreto?.length ?? null,
      paginasColoridas: a.paginasSoPreto ? a.paginas - a.paginasSoPreto.length : null,
      avisos: [`PitStop ainda sem medição (${p.motivo}) — medida do Preflight+ do Prinergy (${a.nome})`, ...a.avisos],
    });
    return { ...p, cobertoPor: a.nome };
  });
  return { pendentes: resultado, substitutos };
}

/** Lê os `checklist_P{n}.json` do PitStop (um por produto). */
export function lerPitStop(jsons: { arquivo: string; conteudo: string }[]): { arquivos: ArquivoMedido[]; pendentes: PendentePitStop[]; erros: string[] } {
  const arquivos: ArquivoMedido[] = [];
  const pendentes: PendentePitStop[] = [];
  const erros: string[] = [];
  for (const { arquivo, conteudo } of jsons) {
    let doc: { produto?: string; itens?: Record<string, ItemPitStop> };
    try {
      doc = JSON.parse(conteudo.replace(/^﻿/, ''));
    } catch {
      erros.push(`${arquivo}: JSON inválido`);
      continue;
    }
    for (const item of Object.values(doc.itens ?? {})) {
      const m = item.medicao;
      const nome = item.nome_final || item.nome || '(sem nome)';
      if (!m || m.erro || !m.paginas) {
        // não some da conta: vira pendência (o Preflight+ das mesmas páginas pode cobrir)
        pendentes.push({
          nome: item.nome || nome,
          componente: item.componente?.trim() || null,
          produto: doc.produto ?? null,
          motivo: m?.erro ? `erro: ${m.erro.slice(0, 120)}` : item.status || 'sem medição',
          cobertoPor: null,
        });
        continue;
      }
      const coloridas = m.miolo?.coloridas ?? null;
      const pb = m.miolo?.pb ?? null;
      const acabamentos = new Set<AcabamentoArquivo>();
      const especiais = separarChapas(m.especiais ?? [], acabamentos);
      const doNome = acabamentoDaChapa(`${item.componente ?? ''} ${nome}`);
      if (doNome && doNome !== 'TECNICA') acabamentos.add(doNome);
      const [frente, verso] = coresPitStop(m.miolo?.rotulo, coloridas ?? 1, especiais);
      const rotulo = m.miolo?.rotulo;
      const resumoCores =
        rotulo === 'misto' && coloridas !== null && pb !== null ? `misto (${coloridas} color., ${pb} PB)` : rotulo || resumo(frente, verso);
      const componente = item.componente?.trim() || null;
      const sugerido = sugerirElemento(`${componente ?? ''} ${nome}`, m.paginas);
      const produto = doc.produto ?? null;
      arquivos.push({
        id: `PITSTOP:${produto ?? ''}:${nome}`,
        fonte: 'PITSTOP',
        nome,
        componente,
        produto,
        medidoEm: item.ultimo_evento ?? null,
        paginas: m.paginas,
        larguraMm: m.formato?.[0] ?? null,
        alturaMm: m.formato?.[1] ?? null,
        paginasForaDoFormato: 0,
        sangriaMm: null,
        coresFrente: frente,
        coresVerso: verso,
        paginasColoridas: coloridas,
        paginasPb: pb,
        // tudo colorido ou tudo PB dá para saber quais; misto fica para o Preflight+ completar
        paginasSoPreto: pb === 0 ? [] : coloridas === 0 && pb ? numeracao(item.nome || nome, m.paginas) : null,
        resumoCores,
        acabamentos: [...acabamentos],
        avisos: [
          ...(m.verif ?? []).filter(([, , problema]) => problema).map(([o, d]) => `${o}: ${d}`),
          ...(item.relatorio ?? []).slice(1).flatMap((r) => r.split(/;\s*/)).filter(Boolean),
        ],
        // componente do PitStop manda: "Outro" fica para quem preenche decidir
        sugestao: componente && componente !== 'Outro' ? componente : sugerido.sugestao,
        tipoSugerido: /miolo/i.test(componente ?? '') ? 'CADERNO' : sugerido.tipoSugerido,
      });
    }
  }
  return { arquivos, pendentes, erros };
}

// ─── Preflight+ (Prinergy) ───────────────────────────────────────────────────

const caixa = (attrs: string, nome: string) => {
  const m = new RegExp(`\\s${nome}="([-\\d.]+)/([-\\d.]+)/([-\\d.]+)/([-\\d.]+)"`).exec(attrs);
  return m ? m.slice(1, 5).map(Number) : null;
};
const texto = (xml: string, tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1]?.trim() || null;

/** Nome do relatório → nome do PDF ("P26924-MIOLO_OrigFileRep_en.xml" → "P26924-MIOLO"). */
export const nomeDoRelatorio = (arquivo: string) => arquivo.replace(/_OrigFileRep_[a-z]{2}\.xml$/i, '');

/** Relatório de partes (".p2_OrigFileRep") e de revisões ficam de fora da sugestão. */
export const relatorioDeParte = (arquivo: string) => /\.p\d+_OrigFileRep_/i.test(arquivo);

/** Lê um relatório Preflight+ (`*_OrigFileRep_en.xml`). */
export function lerPreflight(arquivo: string, xml: string): ArquivoMedido {
  const nome = nomeDoRelatorio(arquivo);
  const docInfo = /<doc_info>([\s\S]*?)<pages>/.exec(xml)?.[1] ?? '';
  const paginasXml = /<pages>([\s\S]*?)<\/pages>/.exec(xml)?.[1] ?? '';
  const paginas = paginasXml.split(/<page\s/).slice(1);

  const formatos = new Map<string, number>();
  const sangrias: number[] = [];
  const chapasPorPagina: string[][] = [];
  const acabamentos = new Set<AcabamentoArquivo>();
  const doNome = acabamentoDaChapa(nome.replace(/^(REV\d+[-_ ]?)?P\d+[-_ ]?/i, ''));
  if (doNome && doNome !== 'TECNICA') acabamentos.add(doNome);
  for (const p of paginas) {
    const attrs = p.slice(0, p.indexOf('>'));
    const trim = caixa(attrs, 'trimbox') ?? caixa(attrs, 'cropbox') ?? caixa(attrs, 'mediabox');
    if (trim) {
      const chave = `${arred1((trim[2] - trim[0]) * PT_MM)}x${arred1((trim[3] - trim[1]) * PT_MM)}`;
      formatos.set(chave, (formatos.get(chave) ?? 0) + 1);
      const bleed = caixa(attrs, 'bleedbox');
      if (bleed) {
        const s = Math.min(trim[0] - bleed[0], trim[1] - bleed[1], bleed[2] - trim[2], bleed[3] - trim[3]);
        sangrias.push(Math.max(0, arred1(s * PT_MM)));
      }
    }
    const nomes = [...p.matchAll(/<platename>([^<]*)<\/platename>/g)].map((m) => nomeChapa(m[1]));
    chapasPorPagina.push(separarChapas(nomes, acabamentos));
  }

  const [formato, qtd] = [...formatos.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const [larguraMm, alturaMm] = formato ? formato.split('x').map(Number) : [null, null];
  const total = paginas.length;
  const ehCor = (c: string[]) => c.some((x) => x !== 'Preto');
  const coloridas = chapasPorPagina.filter(ehCor).length;
  const pb = total - coloridas;
  const numeros = numeracao(nome, total);

  // folha de 1–2 páginas: página 1 = frente, página 2 = verso; caderno: todas as cores nos dois lados
  let frente: string[];
  let verso: string[];
  if (total <= 2) {
    frente = ordenarCores(chapasPorPagina[0] ?? []);
    verso = ordenarCores(chapasPorPagina[1] ?? []);
  } else {
    frente = verso = ordenarCores(chapasPorPagina.flat());
  }
  const sangriaMm = sangrias.length ? Math.min(...sangrias) : null;
  const especiais = ordenarCores(chapasPorPagina.flat()).filter((c) => !CMYK.includes(c));
  const avisos = [
    total - qtd > 0 ? `${total - qtd} página(s) com formato diferente de ${larguraMm} × ${alturaMm} mm` : null,
    sangriaMm === 0 ? 'Sem sangria' : null,
    especiais.length ? `Cores especiais: ${especiais.join(', ')}` : null,
  ].filter((a): a is string => !!a);

  const sugerido = sugerirElemento(nome.replace(/^P\d+[-_ ]?/i, ''), total);
  const revisao = /^REV\d/i.test(nome) || relatorioDeParte(arquivo);
  return {
    id: `PREFLIGHT:${nome}`,
    fonte: 'PREFLIGHT',
    nome,
    componente: null,
    produto: null,
    medidoEm: texto(docInfo, 'modified_timezone'),
    paginas: total,
    larguraMm,
    alturaMm,
    paginasForaDoFormato: total - qtd,
    sangriaMm,
    coresFrente: frente,
    coresVerso: verso,
    paginasColoridas: total > 2 ? coloridas : null,
    paginasPb: total > 2 ? pb : null,
    paginasSoPreto: chapasPorPagina.flatMap((c, i) => (ehCor(c) ? [] : [numeros[i]])),
    resumoCores: total > 2 && coloridas && pb ? `misto (${coloridas} color., ${pb} PB)` : resumo(frente, verso),
    acabamentos: [...acabamentos],
    avisos,
    sugestao: revisao ? null : sugerido.sugestao,
    tipoSugerido: total > 4 ? 'CADERNO' : sugerido.tipoSugerido,
  };
}
