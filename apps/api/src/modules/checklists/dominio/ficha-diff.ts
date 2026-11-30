/** O que mudou entre duas versões da ficha técnica — em palavras, para a linha do tempo. */

const ROTULOS: Record<string, string> = {
  nomeDiretorio: 'Nome do diretório',
  formatoAbertoLarg: 'Formato aberto',
  formatoAbertoAlt: 'Formato aberto',
  formatoFechadoLarg: 'Formato fechado',
  formatoFechadoAlt: 'Formato fechado',
  tipoEncadernacaoId: 'Encadernação',
  paginasTotal: 'Total de páginas',
  tiragem: 'Tiragem',
  sangriaMm: 'Sangria',
  capaComOrelha: 'Capa com orelha',
  orelhaEsquerda: 'Orelha esquerda',
  orelhaDireita: 'Orelha direita',
  pantone: 'Pantone',
  verniz: 'Verniz',
  tipoVernizId: 'Tipo de verniz',
  vernizLocal: 'Local do verniz',
  hotStamping: 'Hot stamping',
  hotStampingLocal: 'Local do hot stamping',
  brilho: 'Brilho',
  textura: 'Textura',
  relevo: 'Relevo',
  tipoRelevoId: 'Tipo de relevo',
  relevoLocal: 'Local do relevo',
  facaEspecial: 'Faca especial',
  tipoFacaEspecialId: 'Tipo de faca especial',
  qtdPecas: 'Qtd. de peças',
  tamanhoAcabamento: 'Tamanho do acabamento',
  modoInsite: 'Aprovação: Insite',
  modoProvaCor: 'Aprovação: prova de cor',
  modoProvaMontada: 'Aprovação: prova montada',
  modoPrototipo: 'Aprovação: protótipo',
  modoPPS: 'Aprovação: PPS',
  provasTubarao: 'Provas tubarão',
  ajusteArquivo: 'Ajuste de arquivo',
  problemasArquivo: 'Problemas no arquivo',
  assinaturaCheckList: 'Assinatura check-list',
  assinaturaFinalizado: 'Assinatura finalizado',
  assinaturaConferencia: 'Assinatura conferência',
};
const IGNORAR = new Set(['id', 'checklistId', 'createdAt', 'updatedAt', 'elements']);
const CAMPOS_ELEMENTO = ['tipo', 'larguraMm', 'alturaMm', 'abertoLarguraMm', 'abertoAlturaMm', 'sangriaMm', 'paginas', 'coresFrenteIds', 'coresVersoIds', 'observacao'] as const;

type Registro = Record<string, unknown>;
interface FichaComElementos {
  elements?: (Registro & { nome: string })[];
}

// null, undefined, '' e [] valem o mesmo; listas comparam pelo conteúdo
const valor = (v: unknown) => (v === undefined || v === null || v === '' ? null : Array.isArray(v) ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : v);

export function diferencasFicha(antes: (Registro & FichaComElementos) | null, depois: Registro & FichaComElementos): string[] {
  const saida = new Set<string>();
  const a = (antes ?? {}) as Registro;
  for (const chave of new Set([...Object.keys(a), ...Object.keys(depois)])) {
    if (IGNORAR.has(chave)) continue;
    if (valor(a[chave]) !== valor(depois[chave])) saida.add(ROTULOS[chave] ?? chave);
  }

  const elAntes = new Map((antes?.elements ?? []).map((e) => [e.nome, e]));
  const elDepois = new Map((depois.elements ?? []).map((e) => [e.nome, e]));
  for (const [nome, e] of elDepois) {
    const velho = elAntes.get(nome);
    if (!velho) saida.add(`Elemento ${nome} incluído`);
    else if (CAMPOS_ELEMENTO.some((c) => valor(velho[c]) !== valor(e[c]))) saida.add(`Elemento ${nome}`);
  }
  for (const nome of elAntes.keys()) if (!elDepois.has(nome)) saida.add(`Elemento ${nome} removido`);
  return [...saida];
}

// ─── Detalhado (histórico de correções): campo, valor antigo e valor novo ──────────

export interface Mudanca {
  campo: string;
  de: string;
  para: string;
}

/** Nome de um item do Banco Mestre a partir do id (encadernação, verniz, cores…). */
export type NomePorId = (id: string) => string;

const ROTULOS_DETALHE: Record<string, string> = {
  ...ROTULOS,
  formatoAbertoLarg: 'Formato aberto — largura',
  formatoAbertoAlt: 'Formato aberto — altura',
  formatoFechadoLarg: 'Formato fechado — largura',
  formatoFechadoAlt: 'Formato fechado — altura',
};
const ROTULOS_ELEMENTO: Record<(typeof CAMPOS_ELEMENTO)[number], string> = {
  tipo: 'tipo',
  larguraMm: 'fechado — largura',
  alturaMm: 'fechado — altura',
  abertoLarguraMm: 'aberto — largura',
  abertoAlturaMm: 'aberto — altura',
  sangriaMm: 'sangria',
  paginas: 'páginas',
  coresFrenteIds: 'cores frente',
  coresVersoIds: 'cores verso',
  observacao: 'observação',
};
const ENUMS: Record<string, string> = { SIM: 'Sim', NAO: 'Não', NENHUM: 'Nenhum', FOLHA: 'Folha', CADERNO: 'Caderno' };

function texto(chave: string, v: unknown, nome: NomePorId): string {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (Array.isArray(v)) return v.map((id) => nome(String(id))).join(', ');
  if (/Ids?$/.test(chave)) return nome(String(v));
  if (typeof v === 'string') return ENUMS[v] ?? v;
  return String(v);
}

/** O que mudou na ficha, campo a campo, com o valor de antes e o de depois. */
export function mudancasFicha(antes: (Registro & FichaComElementos) | null, depois: Registro & FichaComElementos, nome: NomePorId = (id) => id): Mudanca[] {
  const saida: Mudanca[] = [];
  const a = (antes ?? {}) as Registro;
  for (const chave of Object.keys(ROTULOS_DETALHE)) {
    if (valor(a[chave]) === valor(depois[chave])) continue;
    saida.push({ campo: ROTULOS_DETALHE[chave], de: texto(chave, a[chave], nome), para: texto(chave, depois[chave], nome) });
  }

  const elAntes = new Map((antes?.elements ?? []).map((e) => [e.nome, e]));
  const elDepois = new Map((depois.elements ?? []).map((e) => [e.nome, e]));
  const resumo = (e: Registro) =>
    [texto('tipo', e.tipo, nome), e.larguraMm && e.alturaMm ? `${String(e.larguraMm)}×${String(e.alturaMm)} mm` : '', e.paginas ? `${String(e.paginas)} pág.` : '']
      .filter((p) => p && p !== '—')
      .join(', ');
  for (const [nomeEl, e] of elDepois) {
    const velho = elAntes.get(nomeEl);
    if (!velho) {
      saida.push({ campo: `Elemento ${nomeEl}`, de: '—', para: `incluído (${resumo(e)})` });
      continue;
    }
    for (const c of CAMPOS_ELEMENTO) {
      if (valor(velho[c]) === valor(e[c])) continue;
      saida.push({ campo: `Elemento ${nomeEl} — ${ROTULOS_ELEMENTO[c]}`, de: texto(c, velho[c], nome), para: texto(c, e[c], nome) });
    }
  }
  for (const [nomeEl, e] of elAntes) if (!elDepois.has(nomeEl)) saida.push({ campo: `Elemento ${nomeEl}`, de: resumo(e) || 'existia', para: 'removido' });
  return saida;
}

/** Valor de item da conferência em palavras (Sim/Não, OK/Problema/N-A, texto). */
export function textoResposta(valor: string | null | undefined): string {
  const v = (valor ?? '').trim();
  return ({ '': '—', true: 'Sim', false: 'Não', OK: 'OK', PROBLEMA: 'Problema', NA: 'N/A' } as Record<string, string>)[v] ?? v;
}
