import { compactarPaginas, lerRelatorioPitStop, lerResultadosPreflight, traduzirRegra } from './preflight';

// 1ª página real do _relatorio.pdf do PitStop (P26372), como o pdf-parse extrai (resumida)
const PITSTOP = `Relatório para
_00094_job_42409_Sabbia_Catálogo_Linha_Cozinha_297x180mm.pdf
Simulado em Dezembro 3, 2026 por Enfocus PitStop Server 26.07
Relatório de Preflight
Erros encontrados nas páginas 24,36
A resolução da imagem é 70 x 70...76 x 77 ppi - imagem colorida ou em escala de cinza é menor que
120 ppi (2x nas páginas 24,36)
Avisos
A resolução da imagem é 125 x 125...213 x 213 ppi - imagem colorida ou em escala de cinza é entre 121
e 220 ppi (34x nas páginas 4...43)
Informações
Página colorida no formato final (40x nas páginas 1-3,6-11,13-17,19-23,25-29,31-35,37-47)
O documento usa 4 separações, deveriam ser menor que 0. Essas 4 separações são: Black, Cyan,
Magenta, Yellow
Correções
Compactação de imagem alterada usando a compactação JPEG (120x nas páginas 1-4,6-11,13-17,19-
23,25-29,31-35,37-47,52)
objeto removido (847x nas páginas 1-52)
Output Intent removida no nível do documento
Remapeado Espaço de cores de separação para Canal de preto, mantendo impressão sobreposta (4x
na página 5)

-- 1 of 28 --
`;

describe('preflight — relatório do PitStop', () => {
  it('separa erros, avisos, informações e correções, juntando as linhas quebradas', () => {
    const o = lerRelatorioPitStop(PITSTOP);
    expect(o[0]).toEqual({
      gravidade: 'ERRO',
      texto: 'A resolução da imagem é 70 x 70...76 x 77 ppi - imagem colorida ou em escala de cinza é menor que 120 ppi',
      vezes: 2,
      paginas: '24,36',
    });
    expect(o[1]).toMatchObject({ gravidade: 'AVISO', vezes: 34, paginas: '4...43' });
    expect(o[1].texto).toMatch(/entre 121 e 220 ppi$/);
    expect(o.filter((x) => x.gravidade === 'INFO').map((x) => x.texto)).toEqual([
      'Página colorida no formato final',
      'O documento usa 4 separações, deveriam ser menor que 0. Essas 4 separações são: Black, Cyan, Magenta, Yellow',
    ]);
    const correcoes = o.filter((x) => x.gravidade === 'CORRECAO');
    expect(correcoes.map((x) => x.texto)).toEqual([
      'Compactação de imagem alterada usando a compactação JPEG',
      'objeto removido',
      'Output Intent removida no nível do documento',
      'Remapeado Espaço de cores de separação para Canal de preto, mantendo impressão sobreposta',
    ]);
    expect(correcoes[0].paginas).toBe('1-4,6-11,13-17,19-23,25-29,31-35,37-47,52');
    expect(correcoes[3]).toMatchObject({ vezes: 4, paginas: '5' });
  });

  it('texto sem o resumo do preflight → nada', () => {
    expect(lerRelatorioPitStop('qualquer coisa')).toEqual([]);
  });
});

describe('preflight — resultados do Preflight+ (callas)', () => {
  const xml = `<report><document><pages>
    <page id="PAG1" nr="1" trimbox="0/0/10/10"></page><page id="PAG2" nr="2"></page><page id="PAG3" nr="3"></page><page id="PAG4" nr="4"></page>
  </pages></document><profile_info><rules>
    <rule id="RUL23" creator_id="x"><display_name>Text is smaller than 4.5 pt</display_name></rule>
    <rule id="RUL9" creator_id="y" dict_key="z"><display_name>Resolution of color and grayscale images is between 0 and 100 ppi</display_name></rule>
    <rule id="RUL5" creator_id="w"><display_name>Something &quot;new&quot;</display_name></rule>
  </rules></profile_info><results>
    <hits rule_id="RUL23" severity="Warning">
      <hit type="TextFill" page="PAG4" llx="1"><triggers></triggers></hit>
      <hit type="TextFill" page="PAG2" llx="1"></hit><hit type="TextFill" page="PAG3"></hit>
    </hits>
    <hits rule_id="RUL9" severity="Error"><hit type="Image" page="PAG1"></hit></hits>
    <hits rule_id="RUL5" severity="Info"><hit type="Document"></hit></hits>
  </results></report>`;

  it('uma ocorrência por regra, com gravidade, nº de vezes e páginas; erros primeiro; em português', () => {
    expect(lerResultadosPreflight(xml)).toEqual([
      { gravidade: 'ERRO', texto: 'Imagens com resolução entre 0 e 100 ppi', vezes: 1, paginas: '1' },
      { gravidade: 'AVISO', texto: 'Texto menor que 4.5 pt', vezes: 3, paginas: '2-4' },
      { gravidade: 'INFO', texto: 'Something "new"', vezes: 1, paginas: null },
    ]);
  });

  it('traduz as regras comuns e compacta páginas', () => {
    expect(traduzirRegra('Registration color inside TrimBox')).toBe('Cor de registro dentro da área de refile');
    expect(traduzirRegra('Resolution of color and grayscale images is lower than 200 pixels per inch')).toBe('Imagens com resolução abaixo de 200 ppi');
    expect(traduzirRegra('Uma regra própria')).toBe('Uma regra própria');
    expect(compactarPaginas([7, 1, 2, 3, 9, 10])).toBe('1-3,7,9-10');
  });
});
