// Carregado antes de qualquer teste (jest "setupFiles"): aponta pro banco de TESTE
// (`checklist_test`, mesmo servidor/credenciais do .env), nunca pro de desenvolvimento.
import * as fs from 'node:fs';
import * as path from 'node:path';

const envFile = path.resolve(__dirname, '../../.env');
const linha = fs
  .readFileSync(envFile, 'utf8')
  .split(/\r?\n/)
  .find((l) => l.startsWith('DATABASE_URL='));
if (!linha) throw new Error('DATABASE_URL não encontrado em apps/api/.env');

const url = linha.slice('DATABASE_URL='.length).replace(/^"|"$/g, '');
process.env.DATABASE_URL = url.replace(/\/([^/?]+)\?/, '/$1_test?');
process.env.JWT_SECRET = 'test-secret';
