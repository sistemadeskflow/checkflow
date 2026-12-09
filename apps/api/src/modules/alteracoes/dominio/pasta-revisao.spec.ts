import { limparNomeArquivo, nomeAlternativo, pastaDasRevisoes, temPastaDaOp, validarNomePasta } from './pasta-revisao';

const JOBS = '\\\\serverprinergy\\AraxiVolume_SERVERPRINERGY_R\\Jobs';
const OP = `${JOBS}\\P26767_JORNAL OFFLINE ED 8`;

describe('pasta da revisão — criar pela tela', () => {
  it('pasta das revisões: o modelo até o trecho da REV', () => {
    expect(pastaDasRevisoes(`${JOBS}\\{op}\\UserDefinedFolders\\Originais_cliente`, 'P26767', OP)).toBe(`${OP}\\UserDefinedFolders\\Originais_cliente`);
    expect(pastaDasRevisoes(null, 'P26767', OP)).toBe(OP);
    expect(pastaDasRevisoes('\\\\srv\\Alt\\{op}_R{rev}', 'P26767', OP)).toBe('\\\\srv\\Alt');
    expect(pastaDasRevisoes('\\\\srv\\Alteracoes', 'P26767', OP)).toBe('\\\\srv\\Alteracoes\\P26767');
    expect(pastaDasRevisoes(null, 'P26767', '')).toBe('');
  });

  it('só cria onde a pasta da OP faz parte do caminho', () => {
    expect(temPastaDaOp(`${OP}\\UserDefinedFolders\\Originais_cliente`, 'P26767')).toBe(true);
    expect(temPastaDaOp(`${JOBS}\\P26767`, 'p26767')).toBe(true);
    expect(temPastaDaOp(`${JOBS}\\P267670_OUTRA`, 'P26767')).toBe(false);
    expect(temPastaDaOp('\\\\srv\\Alt', 'P26767')).toBe(false);
  });

  it('nome da pasta: aceita "REV1" e "alteracao 07-12-26"; recusa caminho e caracteres proibidos', () => {
    expect(validarNomePasta('  rev1 ')).toEqual({ nome: 'rev1' });
    expect(validarNomePasta('alteracao 07-12-26')).toEqual({ nome: 'alteracao 07-12-26' });
    for (const ruim of ['', '..', '..\\Jobs', 'a/b', 'x:y', 'rev1.', 'CON', 'a?', 'x'.repeat(81)]) expect(validarNomePasta(ruim)).toHaveProperty('erro');
  });

  it('nome do arquivo enviado: só o nome, sem caminho nem caractere proibido; sem sobrescrever', () => {
    expect(limparNomeArquivo('C:\\Users\\op\\Desktop\\arte final.pdf')).toBe('arte final.pdf');
    expect(limparNomeArquivo('../../Jobs/x.pdf')).toBe('x.pdf');
    expect(limparNomeArquivo('capa?:v2.pdf')).toBe('capa__v2.pdf');
    expect(limparNomeArquivo('..')).toBe('arquivo');
    expect(limparNomeArquivo('nul.pdf')).toBe('_nul.pdf');
    expect(limparNomeArquivo(`${'a'.repeat(300)}.pdf`)).toMatch(/^a{176}\.pdf$/);
    expect(nomeAlternativo('arte.pdf', 1)).toBe('arte.pdf');
    expect(nomeAlternativo('arte.pdf', 3)).toBe('arte (3).pdf');
  });
});
