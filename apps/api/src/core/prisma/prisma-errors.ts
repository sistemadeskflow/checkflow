import { Prisma } from '@prisma/client';

/**
 * Detecta uma violação de FK `RESTRICT` do Postgres num erro do Prisma.
 *
 * A maioria das nossas FKs `RESTRICT` (ex. não deixar apagar um Setor com Rota apontando
 * pra ele) é imposta pelo próprio Postgres, não emulada pelo Prisma — por isso chega como
 * `PrismaClientUnknownRequestError`, não o `PrismaClientKnownRequestError`/código `P2003`
 * que a documentação do Prisma sugeriria. Checar a mensagem crua é o que funciona de
 * verdade aqui. Usar sempre que um `.delete()` puder esbarrar numa FK RESTRICT, pra
 * converter o 500 cru num erro claro pro usuário (geralmente sugerindo desativar em vez de
 * apagar, quando a entidade tiver um campo `active`).
 */
export function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError
    ? err.code === 'P2003'
    : err instanceof Error && err.message.includes('violates') && err.message.includes('constraint');
}

/** Violação de índice único (inclusive índice PARCIAL criado à mão na migration, que o Prisma
 * não conhece pelo nome — por isso também procura o nome do índice na mensagem/meta). */
export function isUniqueViolation(err: unknown, indice?: string): boolean {
  const texto = err instanceof Error ? `${err.message} ${JSON.stringify((err as { meta?: unknown }).meta ?? '')}` : '';
  const unico =
    (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') ||
    texto.includes('Unique constraint') ||
    texto.includes('duplicate key');
  return unico && (!indice || texto.includes(indice));
}
