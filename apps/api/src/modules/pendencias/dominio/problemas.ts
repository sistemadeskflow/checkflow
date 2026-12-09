import { PartePendencia, TipoItem } from '@prisma/client';

export interface RespostaComItem {
  id: string;
  valor: string;
  valorOrcado: string | null;
  problema: boolean;
  aceito: boolean;
  item: { rotulo: string; tipo: TipoItem; ordem: number };
}

/** Problemas que ainda exigem decisão: marcados como Problema e não aceitos numa pendência. */
export function problemasEmAberto<T extends RespostaComItem>(respostas: T[]): T[] {
  return respostas.filter((r) => r.problema && !r.aceito);
}

export function descreverProblema(r: RespostaComItem): string {
  // respostas antigas (de antes do formato Deskflow) podem ter orçado × encontrado
  return r.valorOrcado ? `${r.item.rotulo}: orçado ${r.valorOrcado} × encontrado ${r.valor}` : r.item.rotulo;
}

/** Motivo da pendência: "Problemas no arquivo" da ficha técnica, os itens da conferência
 * marcados como Problema, o que diverge do orçado (JDF) e, se houver, os textos preenchidos. */
export function descreverMotivo(problemas: RespostaComItem[], todas: RespostaComItem[], problemaArquivo?: string, divergencias: string[] = []): string {
  const ordenar = (lista: RespostaComItem[]) => [...lista].sort((a, b) => a.item.ordem - b.item.ordem);
  const partes: string[] = [];
  if (problemaArquivo) partes.push(`Problemas no arquivo: ${problemaArquivo}`);
  if (problemas.length) partes.push(`Problema em: ${ordenar(problemas).map(descreverProblema).join('; ')}`);
  if (divergencias.length) partes.push(`Diverge do orçado: ${divergencias.join('; ')}`);
  const textos = ordenar(todas).filter((r) => r.item.tipo === TipoItem.TEXT && r.valor.trim() && !r.valorOrcado);
  if (textos.length) partes.push(`Obs.: ${textos.map((r) => `${r.item.rotulo}: ${r.valor.trim()}`).join('; ')}`);
  return partes.join(' — ');
}

export const MOTIVO_SEM_PROBLEMA = 'Checklist concluído — conferir com o orçamento no ERP';

/** Uma pendência a abrir (ou manter) depois de concluir a rodada. */
export interface PartePorProblema {
  parte: PartePendencia;
  motivo: string;
  /** problema que o cliente precisa saber (barra laranja "avisar o cliente") */
  avisarCliente: boolean;
  /** problema de um tipo só: numa OP já separada, continua a pendência daquele tipo */
  casaCom?: PartePendencia;
}

/**
 * Problema de arquivo E de estrutura (itens da conferência marcados como Problema ou o que
 * diverge do orçado: páginas, formato…) viram duas pendências: o arquivo se resolve com o
 * cliente; a estrutura, com PCP/Comercial. Só um dos dois (ou nenhum) continua uma pendência só.
 */
export function partesDoProblema(abertos: RespostaComItem[], todas: RespostaComItem[], problemaArquivo?: string, divergencias: string[] = []): PartePorProblema[] {
  const temEstrutura = abertos.length > 0 || divergencias.length > 0;
  if (problemaArquivo && temEstrutura) {
    return [
      { parte: PartePendencia.ARQUIVO, motivo: descreverMotivo([], [], problemaArquivo), avisarCliente: true },
      { parte: PartePendencia.ESTRUTURA, motivo: descreverMotivo(abertos, todas, undefined, divergencias), avisarCliente: false },
    ];
  }
  const temProblema = !!problemaArquivo || temEstrutura;
  return [
    {
      parte: PartePendencia.GERAL,
      motivo: temProblema ? descreverMotivo(abertos, todas, problemaArquivo, divergencias) : MOTIVO_SEM_PROBLEMA,
      avisarCliente: temProblema,
      casaCom: problemaArquivo ? PartePendencia.ARQUIVO : temEstrutura ? PartePendencia.ESTRUTURA : undefined,
    },
  ];
}
