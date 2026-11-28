import { TipoItem } from '@prisma/client';

export interface Avaliacao {
  /** item conferido (STATUS precisa de OK/Problema/N-A; Sim/Não e Texto são livres) */
  conferido: boolean;
  /** item STATUS marcado como Problema */
  problema: boolean;
}

/** Converte "1.234,5" / "1234.5" / " 32 " em número; null se não for número. */
export function paraNumero(valor: string): number | null {
  const limpo = valor.trim().replace(/\s/g, '');
  if (!limpo) return null;
  const normalizado = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}

type Regra = (valor: string) => Avaliacao;

/** Uma regra por tipo de item (Strategy) — mesma semântica do checklist do Deskflow. */
const REGRAS: Record<TipoItem, Regra> = {
  BOOLEAN: () => ({ conferido: true, problema: false }),
  TEXT: () => ({ conferido: true, problema: false }),
  STATUS: (v) => ({ conferido: ['OK', 'PROBLEMA', 'NA'].includes(v), problema: v === 'PROBLEMA' }),
};

export function avaliar(tipo: TipoItem, valor: string): Avaliacao {
  return REGRAS[tipo](valor ?? '');
}
