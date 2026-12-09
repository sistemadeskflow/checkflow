import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import type { Request } from 'express';
import { PastaRevisaoService } from './pasta-revisao.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

/** "Jobs" numa pasta temporária: P26767_JORNAL existe; a pasta das revisões é {op}\…\Originais_cliente. */
let jobs: string;
let service: PastaRevisaoService;
const ID = '00000000-0000-0000-0000-000000000001';

function prisma(referencia = 'P26767', enderecoRede = '') {
  return {
    checklist: { findUnique: () => Promise.resolve({ referencia, enderecoRede }) },
    appSettings: {
      findUnique: () => Promise.resolve({ pastaTrabalhos: jobs, pastaAlteracoes: `${jobs}\\{op}\\UserDefinedFolders\\Originais_cliente` }),
    },
  } as unknown as PrismaService;
}

/** Corpo multipart como o navegador manda (FormData). */
function multipart(arquivos: { nome: string; conteudo: string }[]): Request {
  const limite = '----teste123';
  const partes = arquivos.map(
    (a) => `--${limite}\r\nContent-Disposition: form-data; name="arquivos"; filename="${a.nome}"\r\nContent-Type: application/pdf\r\n\r\n${a.conteudo}\r\n`,
  );
  const corpo = Readable.from([Buffer.from(`${partes.join('')}--${limite}--\r\n`, 'utf8')]);
  return Object.assign(corpo, { headers: { 'content-type': `multipart/form-data; boundary=${limite}` } }) as unknown as Request;
}

beforeEach(async () => {
  jobs = await fs.mkdtemp(path.join(os.tmpdir(), 'jobs-'));
  await fs.mkdir(path.join(jobs, 'P26767_JORNAL OFFLINE ED 8'));
  service = new PastaRevisaoService(prisma());
});
afterEach(() => fs.rm(jobs, { recursive: true, force: true }));

describe('pasta da revisão no servidor', () => {
  it('cria a subpasta na pasta real da OP (P26767 → P26767_JORNAL…) e não duplica', async () => {
    const r = await service.criar(ID, 'alteracao 07-12-26');
    expect(r).toEqual({ pasta: path.win32.join(jobs, 'P26767_JORNAL OFFLINE ED 8', 'UserDefinedFolders', 'Originais_cliente', 'alteracao 07-12-26'), jaExistia: false });
    expect((await fs.stat(r.pasta)).isDirectory()).toBe(true);
    expect(await service.criar(ID, 'alteracao 07-12-26')).toMatchObject({ jaExistia: true });
    // nenhuma pasta "P26767" falsa ao lado da certa
    expect(await fs.readdir(jobs)).toEqual(['P26767_JORNAL OFFLINE ED 8']);
  });

  it('recusa nome com caminho e OP sem pasta no servidor', async () => {
    await expect(service.criar(ID, '..\\..\\Jobs')).rejects.toThrow(/não pode ter/);
    await expect(new PastaRevisaoService(prisma('P99999')).criar(ID, 'REV1')).rejects.toThrow(/não encontrada no servidor/);
    expect(await fs.readdir(jobs)).toEqual(['P26767_JORNAL OFFLINE ED 8']);
  });

  it('envia os arquivos para a pasta: nome com acento, sem sobrescrever, sem caminho do navegador', async () => {
    const r1 = await service.enviar(ID, 'REV1', multipart([{ nome: 'alteração capa.pdf', conteudo: '%PDF-1 capa' }, { nome: 'C:\\Users\\x\\miolo.pdf', conteudo: '%PDF-1 miolo' }]));
    expect(r1.arquivos).toEqual([
      { nome: 'alteração capa.pdf', bytes: 11 },
      { nome: 'miolo.pdf', bytes: 12 },
    ]);
    const r2 = await service.enviar(ID, 'REV1', multipart([{ nome: 'miolo.pdf', conteudo: '%PDF-2' }]));
    expect(r2.arquivos).toEqual([{ nome: 'miolo (2).pdf', bytes: 6 }]);
    expect((await fs.readdir(r1.pasta)).sort()).toEqual(['alteração capa.pdf', 'miolo (2).pdf', 'miolo.pdf']);
    expect(await fs.readFile(path.join(r1.pasta, 'miolo.pdf'), 'utf8')).toBe('%PDF-1 miolo');
  });

  it('apaga só os arquivos escolhidos; recusa caminho e pasta', async () => {
    const { pasta } = await service.enviar(
      ID,
      'REV1',
      multipart([
        { nome: 'errado.pdf', conteudo: 'x' },
        { nome: 'certo.pdf', conteudo: 'y' },
        { nome: 'errado 2.pdf', conteudo: 'z' },
      ]),
    );
    await fs.mkdir(path.join(pasta, 'sub'));

    expect(await service.apagar(ID, 'REV1', ['errado.pdf', 'errado 2.pdf', 'sumiu.pdf'])).toEqual({
      pasta,
      apagados: ['errado.pdf', 'errado 2.pdf'],
      naoEncontrados: ['sumiu.pdf'],
    });
    expect((await fs.readdir(pasta)).sort()).toEqual(['certo.pdf', 'sub']);

    await expect(service.apagar(ID, 'REV1', ['..\\..\\certo.pdf'])).rejects.toThrow(/inválido/);
    await expect(service.apagar(ID, 'REV1', ['sub'])).rejects.toThrow(/não é um arquivo/);
    await expect(service.apagar(ID, 'REV1', [])).rejects.toThrow(/Escolha/);
    expect((await fs.readdir(pasta)).sort()).toEqual(['certo.pdf', 'sub']);
  });

  it('sem arquivo no envio: erro e nada de arquivo pela metade', async () => {
    await expect(service.enviar(ID, 'REV1', multipart([]))).rejects.toThrow(/Nenhum arquivo/);
    const pasta = path.join(jobs, 'P26767_JORNAL OFFLINE ED 8', 'UserDefinedFolders', 'Originais_cliente', 'REV1');
    expect(await fs.readdir(pasta)).toEqual([]);
  });
});
