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
const CAMPOS_ELEMENTO = ['tipo', 'larguraMm', 'alturaMm', 'sangriaMm', 'paginas', 'coresFrenteIds', 'coresVersoIds', 'observacao'] as const;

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
