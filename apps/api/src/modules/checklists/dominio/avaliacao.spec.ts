import { TipoItem } from '@prisma/client';
import { avaliar, paraNumero } from './avaliacao';

describe('avaliação de itens do checklist (formato Deskflow)', () => {
  it('OK/Problema/N-A: precisa ser conferido; Problema é problema', () => {
    expect(avaliar(TipoItem.STATUS, 'OK')).toEqual({ conferido: true, problema: false });
    expect(avaliar(TipoItem.STATUS, 'NA')).toEqual({ conferido: true, problema: false });
    expect(avaliar(TipoItem.STATUS, 'PROBLEMA')).toEqual({ conferido: true, problema: true });
    expect(avaliar(TipoItem.STATUS, '')).toEqual({ conferido: false, problema: false });
  });

  it('Sim/Não e Texto nunca bloqueiam nem geram problema', () => {
    expect(avaliar(TipoItem.BOOLEAN, 'false')).toEqual({ conferido: true, problema: false });
    expect(avaliar(TipoItem.TEXT, '')).toEqual({ conferido: true, problema: false });
  });

  it('converte números em formato brasileiro e internacional', () => {
    expect(paraNumero('1.234,50')).toBe(1234.5);
    expect(paraNumero('0.5')).toBe(0.5);
    expect(paraNumero('4x4')).toBeNull();
  });
});
