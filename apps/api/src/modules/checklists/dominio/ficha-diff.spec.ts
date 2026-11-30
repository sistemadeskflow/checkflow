import { mudancasFicha, textoResposta } from './ficha-diff';

describe('mudancasFicha (histórico de correções)', () => {
  const nomes: Record<string, string> = { enc1: 'Lombada quadrada', enc2: 'Grampo', c: 'Cyan', m: 'Magenta' };
  const nome = (id: string) => nomes[id] ?? id;
  const antes = {
    paginasTotal: 32,
    tipoEncadernacaoId: 'enc1',
    verniz: false,
    problemasArquivo: null,
    elements: [
      { nome: 'Capa', tipo: 'FOLHA', larguraMm: 210, alturaMm: 297, coresFrenteIds: ['c'] },
      { nome: 'Marcador', tipo: 'FOLHA', larguraMm: 50, alturaMm: 150 },
    ],
  };

  it('guarda o valor de antes e o de depois, com nomes do Banco Mestre', () => {
    const depois = {
      ...antes,
      paginasTotal: 36,
      tipoEncadernacaoId: 'enc2',
      verniz: true,
      problemasArquivo: 'fonte faltando',
      elements: [{ ...antes.elements[0], coresFrenteIds: ['c', 'm'] }, { nome: 'Miolo', tipo: 'CADERNO', larguraMm: 210, alturaMm: 297, paginas: 32 }],
    };
    expect(mudancasFicha(antes, depois, nome)).toEqual([
      { campo: 'Encadernação', de: 'Lombada quadrada', para: 'Grampo' },
      { campo: 'Total de páginas', de: '32', para: '36' },
      { campo: 'Verniz', de: 'Não', para: 'Sim' },
      { campo: 'Problemas no arquivo', de: '—', para: 'fonte faltando' },
      { campo: 'Elemento Capa — cores frente', de: 'Cyan', para: 'Cyan, Magenta' },
      { campo: 'Elemento Miolo', de: '—', para: 'incluído (Caderno, 210×297 mm, 32 pág.)' },
      { campo: 'Elemento Marcador', de: 'Folha, 50×150 mm', para: 'removido' },
    ]);
  });

  it('nada mudou: lista vazia; respostas em palavras', () => {
    expect(mudancasFicha(antes, { ...antes, elements: antes.elements.map((e) => ({ ...e })) }, nome)).toEqual([]);
    expect([textoResposta('true'), textoResposta('PROBLEMA'), textoResposta(''), textoResposta('azul')]).toEqual(['Sim', 'Problema', '—', 'azul']);
  });
});
