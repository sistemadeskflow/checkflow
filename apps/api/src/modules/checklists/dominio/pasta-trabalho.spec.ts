import { montarPastaAlteracao, montarPastaTrabalho } from './pasta-trabalho';

describe('pastas montadas pelas Configurações › Geral', () => {
  const base = '\\\\serverprinergy\\AraxiVolume_SERVERPRINERGY_R\\Jobs';

  it('trabalho: pasta-base + nº da OP (com ou sem barra no fim, ou {op} no meio)', () => {
    expect(montarPastaTrabalho(base, 'P26657')).toBe(`${base}\\P26657`);
    expect(montarPastaTrabalho(`${base}\\`, ' P26657 ')).toBe(`${base}\\P26657`);
    expect(montarPastaTrabalho('\\\\srv\\Jobs\\{op}\\arte', 'P26657')).toBe('\\\\srv\\Jobs\\P26657\\arte');
    expect(montarPastaTrabalho(null, 'P26657')).toBe('');
    expect(montarPastaTrabalho(base, '')).toBe('');
  });

  it('alteração: sem base = pasta da OP + REVn; com base aceita {op} e {rev}', () => {
    const op = `${base}\\P26657`;
    expect(montarPastaAlteracao(null, 'P26657', 2, op)).toBe(`${op}\\REV2`);
    expect(montarPastaAlteracao('\\\\srv\\Alteracoes', 'P26657', 2, op)).toBe('\\\\srv\\Alteracoes\\P26657\\REV2');
    expect(montarPastaAlteracao('\\\\srv\\Alt\\{op}', 'P26657', 2, op)).toBe('\\\\srv\\Alt\\P26657\\REV2');
    expect(montarPastaAlteracao('\\\\srv\\Alt\\{op}_R{rev}', 'P26657', 2, op)).toBe('\\\\srv\\Alt\\P26657_R2');
    expect(montarPastaAlteracao(null, 'P26657', 1, '')).toBe('');
  });

  it('alteração: {op} usa o nome real da pasta da OP quando ela fica na pasta dos trabalhos (Prinergy)', () => {
    const op = `${base}\\P26657_CATALOGO INPOL`;
    expect(montarPastaAlteracao(`${base}\\{op}\\UserDefinedFolders\\Originais_cliente`, 'P26657', 1, op)).toBe(
      `${base}\\P26657_CATALOGO INPOL\\UserDefinedFolders\\Originais_cliente\\REV1`,
    );
    // pasta de alterações em outro lugar: {op} é só o nº
    expect(montarPastaAlteracao('\\\\srv\\Alteracoes\\{op}', 'P26657', 1, op)).toBe('\\\\srv\\Alteracoes\\P26657\\REV1');
  });
});
