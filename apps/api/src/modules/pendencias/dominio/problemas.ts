import { TipoItem } from '@prisma/client';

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
 * marcados como Problema e, se houver, os textos preenchidos (observações). */
export function descreverMotivo(problemas: RespostaComItem[], todas: RespostaComItem[], problemaArquivo?: string): string {
  const ordenar = (lista: RespostaComItem[]) => [...lista].sort((a, b) => a.item.ordem - b.item.ordem);
  const partes: string[] = [];
  if (problemaArquivo) partes.push(`Problemas no arquivo: ${problemaArquivo}`);
  if (problemas.length) partes.push(`Problema em: ${ordenar(problemas).map(descreverProblema).join('; ')}`);
  const textos = ordenar(todas).filter((r) => r.item.tipo === TipoItem.TEXT && r.valor.trim() && !r.valorOrcado);
  if (textos.length) partes.push(`Obs.: ${textos.map((r) => `${r.item.rotulo}: ${r.valor.trim()}`).join('; ')}`);
  return partes.join(' — ');
}
