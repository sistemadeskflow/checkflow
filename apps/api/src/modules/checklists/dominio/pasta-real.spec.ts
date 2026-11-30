import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolverPastaReal } from './pasta-real';

describe('resolverPastaReal (pasta "OP_DESCRICAO" do Prinergy)', () => {
  let jobs: string;

  beforeAll(async () => {
    jobs = await fs.mkdtemp(path.join(os.tmpdir(), 'jobs-'));
    for (const p of ['P26657_CATALOGO INPOL', 'P266571_OUTRA OP', 'P26905', 'R09417-MOD BIT VU LA']) await fs.mkdir(path.join(jobs, p));
  });
  afterAll(() => fs.rm(jobs, { recursive: true, force: true }));

  it('acha a pasta que começa com o nº da OP; não confunde com OP de nº maior', async () => {
    expect(await resolverPastaReal(path.join(jobs, 'P26657'))).toBe(path.join(jobs, 'P26657_CATALOGO INPOL'));
    expect(await resolverPastaReal(path.join(jobs, 'R09417'))).toBe(path.join(jobs, 'R09417-MOD BIT VU LA'));
  });

  it('acerta o trecho do meio do caminho (ex.: pasta de alterações dentro da pasta da OP)', async () => {
    await fs.mkdir(path.join(jobs, 'P26657_CATALOGO INPOL', 'UserDefinedFolders', 'Originais_cliente', 'ALTERACAO 28-11'), { recursive: true });
    expect(await resolverPastaReal(path.join(jobs, 'P26657', 'UserDefinedFolders', 'Originais_cliente', 'ALTERACAO 28-11'))).toBe(
      path.join(jobs, 'P26657_CATALOGO INPOL', 'UserDefinedFolders', 'Originais_cliente', 'ALTERACAO 28-11'),
    );
    // trecho final que ainda não existe: devolve como veio
    expect(await resolverPastaReal(path.join(jobs, 'P26657', 'NAO_EXISTE'))).toBe(path.join(jobs, 'P26657', 'NAO_EXISTE'));
  });

  it('pasta exata existe: fica com ela; nada encontrado: devolve como veio', async () => {
    expect(await resolverPastaReal(path.join(jobs, 'P26905'))).toBe(path.join(jobs, 'P26905'));
    expect(await resolverPastaReal(path.join(jobs, 'P99999'))).toBe(path.join(jobs, 'P99999'));
    expect(await resolverPastaReal('\\\\servidor-que-nao-existe-xyz\\Jobs\\P1', 300)).toBe('\\\\servidor-que-nao-existe-xyz\\Jobs\\P1');
  });
});
