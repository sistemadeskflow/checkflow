import { lerPitStop, lerPreflight, nomeDoRelatorio, sugerirElemento } from './arquivo-medido';

// trecho real do checklist_P1.json do PitStop (P26372)
const PITSTOP = JSON.stringify({
  op: 'P26372',
  produto: '1',
  itens: {
    'Miolo|job_42409': {
      componente: 'Miolo',
      nome: 'job_42409_Sabbia_Catálogo_Linha_Cozinha_297x180mm.pdf',
      nome_final: 'P26372_P1_Miolo_job_42409_v1_03-12-09h43.pdf',
      ultimo_evento: '2026-12-03T09:43:15',
      medicao: {
        paginas: 52,
        formato: [297.0, 180.0],
        especiais: [],
        verif: [
          ['Tamanho das páginas', 'todas 297 x 180 mm', false],
          ['Páginas do miolo', '52 páginas, múltiplo de 4', false],
        ],
        miolo: { paginas: 52, coloridas: 51, pb: 1, vazias: 0, rotulo: 'misto' },
      },
      relatorio: ['fontes corrigidas', 'A resolução da imagem é 70 x 70 ppi; A resolução da imagem é 125 x 125 ppi'],
    },
    'Miolo|com-erro': { componente: 'Miolo', nome: 'x.pdf', medicao: { erro: 'FileNotFoundError(...)' } },
  },
});

/** Relatório Preflight+ mínimo: páginas em pontos (refile 297×180 mm com 5 mm de sangria). */
function relatorio(paginas: string[][], trim = '42.519699/42.519699/884.409729/552.755676') {
  const pag = paginas
    .map(
      (chapas, i) =>
        `<page id="PAG${i + 1}" nr="${i + 1}" mediabox="0/0/926.93/595.28" trimbox="${trim}" bleedbox="28.3465/28.3465/898.582886/566.928894"><plates>${chapas.length}</plates><platenames>${chapas
          .map((c) => `<platename>${c}</platename>`)
          .join('')}</platenames></page>`,
    )
    .join('');
  return `<?xml version="1.0"?><report><document><doc_info><filename>a.pdf</filename><modified_timezone>2026-12-03T10:05:26-03:00</modified_timezone><pdfxversion>PDF/X-4</pdfxversion></doc_info><pages>${pag}</pages></document></report>`;
}
const CMYK = ['Cyan', 'Magenta', 'Yellow', 'Black'];

describe('medição do arquivo — PitStop', () => {
  it('lê páginas, formato, cores (misto) e avisos; item com erro vira aviso', () => {
    const { arquivos, erros } = lerPitStop([{ arquivo: 'checklist_P1.json', conteudo: '﻿' + PITSTOP }]);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatchObject({
      fonte: 'PITSTOP',
      produto: '1',
      componente: 'Miolo',
      sugestao: 'Miolo',
      tipoSugerido: 'CADERNO',
      paginas: 52,
      larguraMm: 297,
      alturaMm: 180,
      coresFrente: ['Ciano', 'Magenta', 'Amarelo', 'Preto'],
      coresVerso: ['Ciano', 'Magenta', 'Amarelo', 'Preto'],
      paginasColoridas: 51,
      paginasPb: 1,
      resumoCores: 'misto (51 color., 1 PB)',
    });
    expect(arquivos[0].avisos).toEqual(['A resolução da imagem é 70 x 70 ppi', 'A resolução da imagem é 125 x 125 ppi']);
    expect(erros[0]).toMatch(/x\.pdf sem medição/);
  });

  it('rótulo 1x0 → só preto na frente; JSON inválido vira erro', () => {
    const doc = JSON.parse(PITSTOP);
    doc.itens['Miolo|job_42409'].medicao.miolo = { coloridas: 0, pb: 2, rotulo: '1x0' };
    doc.itens['Miolo|job_42409'].componente = 'Marcador';
    const { arquivos, erros } = lerPitStop([
      { arquivo: 'a.json', conteudo: JSON.stringify(doc) },
      { arquivo: 'b.json', conteudo: '{' },
    ]);
    expect(arquivos[0]).toMatchObject({ coresFrente: ['Preto'], coresVerso: [], resumoCores: '1x0', sugestao: 'Marcador' });
    expect(erros).toContain('b.json: JSON inválido');
  });
});

describe('medição do arquivo — Preflight+ do Prinergy', () => {
  it('caderno: conta páginas, refile em mm, sangria e páginas coloridas × só preto', () => {
    const a = lerPreflight('P26372-SIMPLEX_OrigFileRep_en.xml', relatorio([CMYK, CMYK, ['Black'], CMYK, ['Black'], CMYK]));
    expect(a).toMatchObject({
      nome: 'P26372-SIMPLEX',
      paginas: 6,
      larguraMm: 297,
      alturaMm: 180,
      sangriaMm: 5,
      paginasColoridas: 4,
      paginasPb: 2,
      resumoCores: 'misto (4 color., 2 PB)',
      sugestao: 'Miolo',
      tipoSugerido: 'CADERNO',
      medidoEm: '2026-12-03T10:05:26-03:00',
    });
    expect(a.avisos).toEqual([]);
  });

  it('folha de 2 páginas: página 1 = frente, página 2 = verso; cor especial aparece pelo nome', () => {
    const a = lerPreflight('P26924-CAPA-original_OrigFileRep_en.xml', relatorio([[...CMYK, 'PANTONE 186 C'], ['Black']]));
    expect(a).toMatchObject({
      sugestao: 'Capa',
      tipoSugerido: 'FOLHA',
      coresFrente: ['Ciano', 'Magenta', 'Amarelo', 'Preto', 'PANTONE 186 C'],
      coresVerso: ['Preto'],
      resumoCores: '4+1x1',
    });
    expect(a.avisos).toContain('Cores especiais: PANTONE 186 C');
  });

  it('chapa técnica não é cor: HOT STAMP / FACA viram acabamento, marca de dobra some', () => {
    const a = lerPreflight('P26831_REVESTIMENTO_OrigFileRep_en.xml', relatorio([[...CMYK, 'HOT STAMP', 'Marca-Dobra', 'FACA'], ['Black']]));
    expect(a.coresFrente).toEqual(['Ciano', 'Magenta', 'Amarelo', 'Preto']);
    expect(a.acabamentos.sort()).toEqual(['FACA', 'HOT_STAMPING']);
    expect(a.avisos).toEqual([]);
    expect(lerPreflight('P26924-VERNIZ_OrigFileRep_en.xml', relatorio([['Black']])).acabamentos).toEqual(['VERNIZ']);
  });

  it('verniz, revisão e parte não são sugeridos como elemento', () => {
    expect(lerPreflight('P26924-VERNIZ_OrigFileRep_en.xml', relatorio([['Verniz']])).sugestao).toBeNull();
    expect(lerPreflight('REV1-P26946-LIVRO_OrigFileRep_en.xml', relatorio([CMYK, CMYK, CMYK])).sugestao).toBeNull();
    expect(lerPreflight('P26831_REVESTIMENTO.p2_OrigFileRep_en.xml', relatorio([CMYK])).sugestao).toBeNull();
    expect(nomeDoRelatorio('P26924-GUARDAS_OrigFileRep_en.xml')).toBe('P26924-GUARDAS');
  });

  it('sugere o elemento pelo nome do arquivo', () => {
    expect(sugerirElemento('REVESTIMENTO-ORIGINAL', 2).sugestao).toBe('Revestimento');
    expect(sugerirElemento('Guarda Inicial', 2).sugestao).toBe('Guardas');
    expect(sugerirElemento('A FILHA NATAL MIOLO', 300)).toEqual({ sugestao: 'Miolo', tipoSugerido: 'CADERNO' });
    expect(sugerirElemento('arquivo qualquer', 1).sugestao).toBeNull();
  });
});
