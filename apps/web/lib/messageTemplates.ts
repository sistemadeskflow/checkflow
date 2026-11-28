/** Modelos padrão (como no Deskflow) usados quando ainda não há modelo próprio cadastrado em
 * Configurações Gerais — ficam só no front, nunca gravados no banco até a pessoa editar. */
export const DEFAULT_TEMPLATE_PROBLEMA =
  'Olá, {cliente}! Referente ao seu trabalho {op}, encontramos pontos que precisam da sua atenção:\n{mensagem}';

export const DEFAULT_TEMPLATE_SITUACAO = 'Olá, {cliente}! Seu trabalho {op} está na situação: {situacao}.';

export interface TemplateVars {
  cliente?: string;
  op?: string;
  situacao?: string;
  mensagem?: string;
}

/** Substitui {cliente} {op} {situacao} {mensagem} — token sem valor vira vazio, nunca fica literal. */
export function renderTemplate(template: string, vars: TemplateVars) {
  return template.replace(/\{(cliente|op|situacao|mensagem)\}/g, (_m, key: keyof TemplateVars) => vars[key] ?? '');
}
