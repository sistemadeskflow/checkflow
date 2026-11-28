const DEV_FALLBACK_SECRET = 'dev-secret-change-me';

/**
 * Única fonte da verdade pro segredo do JWT. Em produção, recusa subir se a variável de
 * ambiente não estiver configurada — o valor padrão de desenvolvimento nunca pode vazar
 * silenciosamente pra uma instalação real (isso invalidaria a segurança de todos os tokens).
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET não configurado. Defina essa variável de ambiente antes de subir em produção — ' +
        'nunca use o valor padrão de desenvolvimento numa instalação real.',
    );
  }

  // eslint-disable-next-line no-console
  console.warn('[deskflow] JWT_SECRET não definido — usando segredo de desenvolvimento. Configure antes de produção.');
  return DEV_FALLBACK_SECRET;
}
