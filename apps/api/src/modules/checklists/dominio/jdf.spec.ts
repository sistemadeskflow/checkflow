import { jdfExemplo } from '../../../test-utils/jdf-exemplo';
import { ehFsc, JdfInvalidoError, lerJdf } from './jdf';

describe('lerJdf (JDF do Metrics)', () => {
  const orcado = lerJdf(jdfExemplo('T10001'));

  it('lê os dados da OP: cliente, trabalho, contato, prazo, tiragem, formato e encadernação', () => {
    expect(orcado).toMatchObject({
      op: 'T10001',
      trabalho: 'LIVRO EXEMPLO',
      fsc: false,
      cliente: 'EDITORA EXEMPLO LTDA',
      clienteCodigo: '123',
      contato: { nome: 'Contato Exemplo', telefone: '0000000000' },
      prazo: '2027-02-01T14:00:00-03:00',
      tiragem: 1000,
      // pontos → mm; o produto (160×225) não bate com o miolo → vale o miolo (TrimSize)
      formatoFechado: { larguraMm: 166, alturaMm: 199 },
      encadernacao: 'SoftCover',
      lombadaMm: 10,
      geradoEm: '2026-11-27T10:00:00-03:00',
    });
  });

  it('formato fechado: capa dura traz o papelão no produto (ex.: P26934 268×210) → vale o miolo; se bate com um miolo, vale o produto', () => {
    expect(orcado.partes.find((p) => p.nome === 'Miolo')?.formato).toEqual({ larguraMm: 166, alturaMm: 199 });
    // produto igual ao miolo (brochura, vários modelos): fica o do produto
    const mesmo = lerJdf(jdfExemplo('T10003').replace('Dimensions="453.54330708 637.79527559 0"', 'Dimensions="470.55 564.09 0"'));
    expect(mesmo.formatoFechado).toEqual({ larguraMm: 166, alturaMm: 199 });
    // sem TrimSize nas partes: fica o do produto
    const semMiolo = lerJdf(jdfExemplo('T10004').replace(/ TrimSize="[^"]*"/g, ''));
    expect(semMiolo.formatoFechado).toEqual({ larguraMm: 160, alturaMm: 225 });
  });

  it('FSC: o Metrics só informa no nome do trabalho (antes ou depois)', () => {
    expect(lerJdf(jdfExemplo('T10002').replace(/LIVRO EXEMPLO/g, 'FSC - LIVRO - DA GUERRA DOS MARES')).fsc).toBe(true);
    expect(ehFsc('Livros Ninoca dorminhoca - FSC')).toBe(true);
    expect(ehFsc('LIVRO PNLD 2024 -  A PEDRA DO MEIO DIA - FSC')).toBe(true);
    expect(ehFsc('TABLOIDE LOJAS MSC - 4 PAGINAS')).toBe(false);
    expect(ehFsc('LIVRO FSCALIZADO', null, undefined)).toBe(false);
  });

  it('agrupa os cadernos do miolo, traduz as cores e separa o verniz', () => {
    expect(orcado.partes).toEqual([
      expect.objectContaining({ nome: 'Capa', tipo: 'CAPA', paginas: 4, coresFrente: ['Preto', 'Magenta', 'Amarelo', 'Ciano'], coresVerso: [], vernizes: ['VERNIZ UV BRILHO SERIGRAFICO'], papel: 'Cartao Supremo', gramatura: 250, impressao: 'Impressao F 4x0' }),
      expect.objectContaining({ nome: 'Miolo', tipo: 'MIOLO', paginas: 32, cadernos: 2, coresVerso: ['Preto', 'Magenta', 'Amarelo', 'Ciano'], vernizes: [], papel: 'Offset', gramatura: 90 }),
      expect.objectContaining({ nome: 'Guarda', tipo: 'GUARDA', paginas: 8, coresVerso: ['Preto', 'Ciano'] }),
    ]);
  });

  it('recusa o que não é JDF', () => {
    expect(() => lerJdf('<html><body/></html>')).toThrow(JdfInvalidoError);
  });
});
