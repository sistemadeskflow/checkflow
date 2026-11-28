import { jdfExemplo } from '../../../test-utils/jdf-exemplo';
import { JdfInvalidoError, lerJdf } from './jdf';

describe('lerJdf (JDF do Metrics)', () => {
  const orcado = lerJdf(jdfExemplo('T10001'));

  it('lê os dados da OP: cliente, trabalho, contato, prazo, tiragem, formato e encadernação', () => {
    expect(orcado).toMatchObject({
      op: 'T10001',
      trabalho: 'LIVRO EXEMPLO',
      cliente: 'EDITORA EXEMPLO LTDA',
      clienteCodigo: '123',
      contato: { nome: 'Contato Exemplo', telefone: '0000000000' },
      prazo: '2027-02-01T14:00:00-03:00',
      tiragem: 1000,
      // pontos → mm
      formatoFechado: { larguraMm: 160, alturaMm: 225 },
      encadernacao: 'SoftCover',
      lombadaMm: 10,
      geradoEm: '2026-11-27T10:00:00-03:00',
    });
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
