/**
 * Erros e avisos de preflight dos arquivos do trabalho, para o box "Preflight do arquivo".
 *
 * - PitStop: o `_relatorio.pdf` gravado ao lado do arquivo normalizado (2 Normalizados) — a 1ª
 *   página resume em português: "Erros encontrados nas páginas …", "Avisos", "Informações" e
 *   "Correções", cada linha com "(Nx nas páginas …)". Aqui chega só o texto já extraído.
 * - Preflight+ do Prinergy: `<results><hits rule_id severity>` do relatório XML (callas), com o
 *   nome da regra no perfil (`<rule id><display_name>`, em inglês — traduzido o que é comum).
 */

export type Gravidade = 'ERRO' | 'AVISO' | 'INFO' | 'CORRECAO';

export interface OcorrenciaPreflight {
  gravidade: Gravidade;
  texto: string;
  /** quantas vezes o problema aparece no arquivo */
  vezes: number | null;
  /** páginas como o relatório informa ("24,36", "4...43", "1-52") */
  paginas: string | null;
}

const ORDEM: Record<Gravidade, number> = { ERRO: 0, AVISO: 1, INFO: 2, CORRECAO: 3 };
export const ordenarOcorrencias = (o: OcorrenciaPreflight[]) => [...o].sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade]);

// ─── PitStop (texto do _relatorio.pdf) ─────────────────────────────────────────

const SECOES: [RegExp, Gravidade][] = [
  [/^Erros( encontrados.*)?$/i, 'ERRO'],
  [/^Avisos( encontrados.*)?$/i, 'AVISO'],
  [/^Informações$/i, 'INFO'],
  [/^Correções$/i, 'CORRECAO'],
];
/** fim do resumo: rodapé da página ou o começo das informações gerais */
const FIM = /^(-- \d+ of \d+ --|Relatório para|Informações Gerais do Arquivo|Gerado para:)/i;

/** "texto (34x nas páginas 4...43)" → texto, vezes e páginas. */
function ocorrenciaPitStop(gravidade: Gravidade, linha: string): OcorrenciaPreflight {
  const m = /^(.*?)\s*\((\d+)x\s+nas?\s+páginas?\s+([^)]*)\)\s*$/i.exec(linha);
  if (!m) return { gravidade, texto: linha, vezes: null, paginas: null };
  return { gravidade, texto: m[1], vezes: Number(m[2]), paginas: m[3].replace(/\s+/g, '') };
}

export function lerRelatorioPitStop(texto: string): OcorrenciaPreflight[] {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  const inicio = linhas.findIndex((l) => /^Relatório de Preflight$/i.test(l));
  if (inicio < 0) return [];
  const itens: OcorrenciaPreflight[] = [];
  let gravidade: Gravidade | null = null;
  let atual = '';
  const fechar = () => {
    if (gravidade && atual) itens.push(ocorrenciaPitStop(gravidade, atual));
    atual = '';
  };
  for (const linha of linhas.slice(inicio + 1)) {
    if (!linha) continue;
    if (FIM.test(linha)) break;
    const secao = SECOES.find(([p]) => p.test(linha));
    if (secao) {
      fechar();
      gravidade = secao[1];
      continue;
    }
    // linha quebrada no PDF: continua o item se o anterior não terminou ")" e a linha não
    // começa um item novo (maiúscula) — ou se o anterior parou em vírgula, dois-pontos ou hífen
    const continua = atual && !atual.endsWith(')') && (!/^[A-ZÀ-Ý]/.test(linha) || /[,:-]$/.test(atual));
    if (continua) atual += (atual.endsWith('-') ? '' : ' ') + linha;
    else {
      fechar();
      atual = linha;
    }
  }
  fechar();
  return itens;
}

// ─── Preflight+ (results do XML callas) ────────────────────────────────────────

const TRADUCOES: [RegExp, string][] = [
  [/^Resolution of (?:color and grayscale|colou?r|grayscale) images is between (\d+) and (\d+) ppi$/i, 'Imagens com resolução entre $1 e $2 ppi'],
  [/^Resolution of (?:color and grayscale|colou?r|grayscale) images is lower than (\d+) (?:pixels per inch|ppi)$/i, 'Imagens com resolução abaixo de $1 ppi'],
  [/^Resolution of (?:1-bit|bitmap) images is lower than (\d+)/i, 'Imagens de traço com resolução abaixo de $1 ppi'],
  [/^Text is smaller than ([\d.]+) ?pt$/i, 'Texto menor que $1 pt'],
  [/^Registration colou?r inside TrimBox$/i, 'Cor de registro dentro da área de refile'],
  [/^Object uses RGB$/i, 'Objeto em RGB'],
  [/^Uses device independent colou?r$/i, 'Usa cor independente de dispositivo (Lab/ICC)'],
  [/^Size is not equal for all pages$/i, 'Páginas com tamanhos diferentes'],
  [/^Font (?:is )?not embedded$/i, 'Fonte não incorporada'],
  [/white.*overprint|overprint.*white/i, 'Branco com sobreimpressão'],
  [/^Total area coverage.*?(\d+)\s*%/i, 'Cobertura total de tinta acima de $1%'],
  [/^(?:Line width|Lines?) .*(?:less|thinner) than ([\d.]+) ?pt/i, 'Linha mais fina que $1 pt'],
  [/^Uses? spot colou?rs?$/i, 'Usa cor especial'],
  [/transparen/i, 'Usa transparência'],
  [/bleed/i, 'Sangria insuficiente'],
];
export const traduzirRegra = (nome: string) => {
  const limpo = nome.trim();
  for (const [p, t] of TRADUCOES) if (p.test(limpo)) return limpo.replace(p, t);
  return limpo;
};

const GRAVIDADE_CALLAS: Record<string, Gravidade> = { error: 'ERRO', warning: 'AVISO', info: 'INFO' };
const entidades = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Páginas "1,2,3,7" → "1-3,7". */
export function compactarPaginas(paginas: number[]): string {
  const ord = [...new Set(paginas)].sort((a, b) => a - b);
  const partes: string[] = [];
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1] === ord[j] + 1) j++;
    partes.push(j > i ? `${ord[i]}-${ord[j]}` : String(ord[i]));
    i = j + 1;
  }
  return partes.join(',');
}

export function lerResultadosPreflight(xml: string): OcorrenciaPreflight[] {
  const nomes = new Map<string, string>();
  for (const m of xml.matchAll(/<rule id="(RUL\d+)"[^>]*>\s*<display_name>([^<]*)<\/display_name>/g)) nomes.set(m[1], entidades(m[2]));
  const nrPagina = new Map<string, number>();
  for (const m of xml.matchAll(/<page id="(PAG\d+)" nr="(\d+)"/g)) nrPagina.set(m[1], Number(m[2]));

  const resultados = /<results>([\s\S]*?)<\/results>/.exec(xml)?.[1] ?? '';
  const ocorrencias: OcorrenciaPreflight[] = [];
  for (const m of resultados.matchAll(/<hits rule_id="(RUL\d+)" severity="(\w+)">([\s\S]*?)<\/hits>/g)) {
    const hits = [...m[3].matchAll(/<hit\b[^>]*>/g)].map((h) => /\spage="(PAG\d+)"/.exec(h[0])?.[1]);
    const paginas = hits.map((h) => (h ? nrPagina.get(h) : undefined)).filter((p): p is number => p !== undefined);
    ocorrencias.push({
      gravidade: GRAVIDADE_CALLAS[m[2].toLowerCase()] ?? 'INFO',
      texto: traduzirRegra(nomes.get(m[1]) ?? m[1]),
      vezes: hits.length || null,
      paginas: paginas.length ? compactarPaginas(paginas) : null,
    });
  }
  return ordenarOcorrencias(ocorrencias);
}
