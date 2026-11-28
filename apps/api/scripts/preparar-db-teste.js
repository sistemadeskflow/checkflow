// Cria (se faltar) o banco de TESTE `<banco>_test` e aplica as migrations pendentes.
// Não apaga dados — os testes limpam as tabelas sozinhos (ver src/test-utils/db.ts).
// Uso: npm run db:test --workspace=apps/api
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const env = fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf8');
const linha = env.split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
const url = linha.slice('DATABASE_URL='.length).replace(/^"|"$/g, '').replace(/\/([^/?]+)\?/, '/$1_test?');

execSync('npx prisma migrate deploy', {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
