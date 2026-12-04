import { XMLParser } from 'fast-xml-parser';

/**
 * Leitura do JDF que o Metrics (IQuote JDF Connector) grava para cada OP — `M3Job{OP}.jdf`.
 * O arquivo é JDF 1.3 só de pré-impressão (ICS MISPRE): traz produto, partes, páginas, cores
 * por lado, papel, formato e encadernação. Acabamentos (hot, relevo, faca, laminação) NÃO vêm
 * nele — o único acabamento que aparece é o verniz, como cor especial.
 *
 * Medidas do JDF estão em pontos (1 pt = 1/72 pol).
 */

export type TipoParteOrcada = 'CAPA' | 'MIOLO' | 'GUARDA' | 'OUTRO';

export interface ParteOrcada {
  /** nome da parte no Metrics, sem nº de páginas e sem o nº do caderno ("Miolo", "Guarda", "Revestimento") */
  nome: string;
  tipo: TipoParteOrcada;
  paginas: number;
  /** o Metrics divide o miolo em cadernos ("Miolo 32p - 1" … "- 11"): aqui eles vêm somados */
  cadernos: number;
  /** cores de processo já em português (Preto, Ciano, Magenta, Amarelo) + cores especiais */
  coresFrente: string[];
  coresVerso: string[];
  vernizes: string[];
  papel: string | null;
  gramatura: number | null;
  /** como o Metrics descreve a impressão (ex.: "Impressao REV 4x4") */
  impressao: string | null;
  /** formato refilado da parte (TrimSize); no revestimento de capa dura é o tamanho do papelão */
  formato: { larguraMm: number; alturaMm: number } | null;
}

export interface OrcadoJdf {
  op: string;
  trabalho: string | null;
  /** trabalho certificado FSC — o Metrics só informa no nome ("FSC - LIVRO…", "… - FSC") */
  fsc: boolean;
  cliente: string | null;
  clienteCodigo: string | null;
  contato: { nome: string; telefone: string | null } | null;
  /** prazo de entrega (NodeInfo/LastEnd) em ISO */
  prazo: string | null;
  tiragem: number | null;
  formatoFechado: { larguraMm: number; alturaMm: number } | null;
  /** valor do JDF (HardCover, SoftCover, SaddleStitch…) */
  encadernacao: string | null;
  lombadaMm: number | null;
  partes: ParteOrcada[];
  /** quando o Metrics gerou o arquivo */
  geradoEm: string | null;
}

type No = { [chave: string]: string | No[] };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseAttributeValue: false,
  // todo elemento vira lista: a estrutura fica uniforme, seja 1 ou N filhos
  isArray: (_nome, _caminho, _folha, atributo) => !atributo,
});

const CORES_PROCESSO: Record<string, string> = { Black: 'Preto', Cyan: 'Ciano', Magenta: 'Magenta', Yellow: 'Amarelo' };

const attr = (n: No | undefined, a: string): string | undefined => {
  const v = n?.[`@${a}`];
  return typeof v === 'string' ? v.trim() : undefined;
};
const filhos = (n: No | undefined, nome: string): No[] => (Array.isArray(n?.[nome]) ? (n![nome] as No[]) : []);

function descendentes(n: No, nome: string, saida: No[] = []): No[] {
  for (const [chave, valor] of Object.entries(n)) {
    if (!Array.isArray(valor)) continue;
    for (const filho of valor) {
      if (chave === nome) saida.push(filho);
      descendentes(filho, nome, saida);
    }
  }
  return saida;
}

const ptParaMm = (pt: number) => Math.round(((pt * 25.4) / 72) * 10) / 10;
const numero = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const unicos = (lista: string[]) => [...new Set(lista)];

/** "Miolo 32p - 3" → "Miolo 32p" (agrupa os cadernos) */
const semCaderno = (nome: string) => nome.replace(/\s+-\s*\d+$/, '').trim();
/** "Guarda  8p / 4p" → "Guarda" */
const semPaginas = (nome: string) => nome.replace(/\s+\d+\s*p\b.*$/i, '').replace(/\s+/g, ' ').trim() || nome.trim();

function tipoDaParte(nome: string, productType: string | undefined): TipoParteOrcada {
  if (/guarda/i.test(nome)) return 'GUARDA';
  if (productType && /cover/i.test(productType)) return 'CAPA';
  if (/capa|revestimento/i.test(nome)) return 'CAPA';
  if (productType === 'Body' || /miolo/i.test(nome)) return 'MIOLO';
  return 'OUTRO';
}

export class JdfInvalidoError extends Error {}

/** "771.02 578.27" (pontos) → { larguraMm, alturaMm }; null se não vier. */
function medida(valor: string | undefined) {
  const [l, a] = (valor ?? '').trim().split(/\s+/).map(Number);
  return l > 0 && a > 0 ? { larguraMm: ptParaMm(l), alturaMm: ptParaMm(a) } : null;
}

/** FSC como palavra no nome do trabalho (não pega "MSC", "FSCA"…). */
export const ehFsc = (...nomes: (string | null | undefined)[]) => nomes.some((n) => !!n && /(^|[^A-Z0-9])FSC([^A-Z0-9]|$)/i.test(n));

export function lerJdf(xml: string): OrcadoJdf {
  let doc: No;
  try {
    doc = parser.parse(xml) as No;
  } catch {
    throw new JdfInvalidoError('Arquivo JDF ilegível');
  }
  const raiz = filhos(doc, 'JDF')[0];
  if (!raiz) throw new JdfInvalidoError('O arquivo não é um JDF');

  // índice por ID: os recursos se referenciam por rRef
  const porId = new Map<string, No>();
  (function indexar(n: No) {
    const id = attr(n, 'ID');
    if (id) porId.set(id, n);
    for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(indexar);
  })(raiz);
  const ref = (n: No | undefined) => porId.get(attr(n, 'rRef') ?? '');

  // ── dados da OP (nó raiz) ──
  const poolRaiz = filhos(raiz, 'ResourcePool')[0];
  const linksRaiz = filhos(raiz, 'ResourceLinkPool')[0];
  const cliente = filhos(poolRaiz, 'CustomerInfo')[0];
  const contato = filhos(poolRaiz, 'Contact')[0];
  const pessoa = ref(filhos(contato, 'PersonRef')[0]);
  const empresa = ref(filhos(contato, 'CompanyRef')[0]) ?? filhos(poolRaiz, 'Company')[0];
  const telefone = filhos(contato, 'ComChannel').find((c) => attr(c, 'ChannelType') === 'Phone');
  const final = filhos(linksRaiz, 'ComponentLink').find((l) => attr(l, 'Usage') === 'Output');
  const produtoFinal = ref(final);
  const encadernacao = descendentes(raiz, 'BindingType')[0];
  const lombadas = descendentes(raiz, 'StripCellParams').map((s) => numero(attr(s, 'Spine'))).filter((v): v is number => v !== null && v > 0);
  const criado = filhos(filhos(raiz, 'AuditPool')[0], 'Created')[0];

  // ── partes impressas: cada Product com RunList de páginas ──
  const grupos = new Map<string, ParteOrcada>();
  for (const produto of descendentes(raiz, 'JDF').filter((j) => attr(j, 'Type') === 'Product')) {
    const pool = filhos(produto, 'ResourcePool')[0];
    const runList = filhos(pool, 'RunList').find((r) => numero(attr(r, 'NPage')) !== null);
    if (!runList) continue;
    const nomeCompleto = attr(produto, 'DescriptiveName') ?? 'Parte';
    const chave = semCaderno(nomeCompleto);
    const saida = ref(filhos(filhos(produto, 'ResourceLinkPool')[0], 'ComponentLink').find((l) => attr(l, 'Usage') === 'Output'));

    const lado = (side: string) =>
      descendentes(produto, 'ExposedMedia')
        .filter((e) => attr(e, 'Side') === side)
        .flatMap((e) => filhos(e, 'ExposedMedia').map((s) => attr(s, 'Separation') ?? ''))
        .filter(Boolean);
    const separacoes = [...lado('Front'), ...lado('Back')];
    const ehVerniz = (s: string) => /verniz|varnish/i.test(s);
    const traduzir = (s: string[]) => unicos(s.filter((x) => !ehVerniz(x)).map((x) => CORES_PROCESSO[x] ?? x));

    const folha = descendentes(produto, 'StrippingParams').find((s) => attr(s, 'SheetName') && attr(s, 'DescriptiveName'));
    const papel = descendentes(produto, 'MediaRef')
      .map(ref)
      .find((m) => attr(m, 'MediaType') === 'Paper');

    const parte: ParteOrcada = {
      nome: semPaginas(chave),
      tipo: tipoDaParte(chave, attr(saida, 'ProductType')),
      paginas: numero(attr(runList, 'NPage')) ?? 0,
      cadernos: 1,
      coresFrente: traduzir(lado('Front')),
      coresVerso: traduzir(lado('Back')),
      vernizes: unicos(separacoes.filter(ehVerniz)),
      papel: attr(papel, 'Brand') ?? attr(papel, 'DescriptiveName') ?? null,
      gramatura: numero(attr(papel, 'Weight')),
      impressao: (attr(folha, 'DescriptiveName') ?? '').replace(/-\d+$/, '') || null,
      formato: medida(
        descendentes(produto, 'StripCellParams')
          .map((p) => attr(p, 'TrimSize'))
          .find(Boolean),
      ),
    };
    const existente = grupos.get(chave);
    if (!existente) {
      grupos.set(chave, parte);
      continue;
    }
    existente.paginas += parte.paginas;
    existente.cadernos += 1;
    existente.coresFrente = unicos([...existente.coresFrente, ...parte.coresFrente]);
    existente.coresVerso = unicos([...existente.coresVerso, ...parte.coresVerso]);
    existente.vernizes = unicos([...existente.vernizes, ...parte.vernizes]);
  }

  // formato fechado = o do miolo (o arquivo). Em capa dura o "Dimensions" do produto final é o
  // papelão da capa (ex.: miolo 272×204, capa 268×210): se ele não bate com nenhum miolo, vale o
  // miolo. Se bate (ex.: vários modelos 150×210 e 105×150), ou não há miolo, fica o do produto.
  const partes = [...grupos.values()];
  const doProduto = medida(attr(produtoFinal, 'Dimensions'));
  const formatosMiolo = partes.filter((p) => p.tipo === 'MIOLO' && p.formato).map((p) => p.formato!);
  const igual = (a: { larguraMm: number; alturaMm: number }, b: { larguraMm: number; alturaMm: number }) => a.larguraMm === b.larguraMm && a.alturaMm === b.alturaMm;
  const formatoFechado = doProduto && (!formatosMiolo.length || formatosMiolo.some((m) => igual(m, doProduto))) ? doProduto : (formatosMiolo[0] ?? doProduto);

  const trabalho = attr(cliente, 'CustomerJobName') ?? attr(raiz, 'DescriptiveName') ?? null;
  return {
    op: attr(raiz, 'JobID') ?? '',
    trabalho,
    fsc: ehFsc(attr(cliente, 'CustomerJobName'), attr(raiz, 'DescriptiveName')),
    cliente: attr(empresa, 'OrganizationName') ?? null,
    clienteCodigo: attr(cliente, 'CustomerID') ?? null,
    contato: pessoa ? { nome: attr(pessoa, 'DescriptiveName') ?? attr(pessoa, 'FirstName') ?? '', telefone: attr(telefone, 'Locator') ?? null } : null,
    prazo: attr(filhos(poolRaiz, 'NodeInfo')[0], 'LastEnd') ?? null,
    tiragem: numero(attr(final, 'Amount')),
    formatoFechado,
    encadernacao: attr(encadernacao, 'Actual') ?? null,
    lombadaMm: lombadas.length ? ptParaMm(Math.max(...lombadas)) : null,
    partes,
    geradoEm: attr(criado, 'TimeStamp') ?? null,
  };
}
