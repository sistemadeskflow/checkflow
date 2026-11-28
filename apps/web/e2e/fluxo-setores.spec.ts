import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { CLIENTE_SEED, COMERCIAL_CREDENTIALS, ORCAMENTO_CREDENTIALS, PCP_CREDENTIALS, PRE_CREDENTIALS, RECEPCAO_CREDENTIALS, abrirOp } from './helpers/api';
import { loginContext } from './helpers/auth';

// O processo pedido: recepção cadastra OP + cliente + endereço de rede → a OP fica na fila →
// um operador disponível assume e preenche a ficha. Cada pessoa na própria sessão.
// Fluxo: todo checklist concluído vai para o PCP conferir com o orçamento → PCP aprova,
// reenvia à pré ou envia ao Comercial → Comercial encaminha ao Orçamento ou devolve ao PCP
// com condição.
let rec: BrowserContext;
let orc: BrowserContext;
let pre: BrowserContext;
let pcp: BrowserContext;
let com: BrowserContext;

test.beforeAll(async ({ browser }) => {
  rec = await loginContext(browser, RECEPCAO_CREDENTIALS, 'recepcao');
  pre = await loginContext(browser, PRE_CREDENTIALS, 'pre');
  pcp = await loginContext(browser, PCP_CREDENTIALS, 'pcp');
  com = await loginContext(browser, COMERCIAL_CREDENTIALS, 'comercial');
  orc = await loginContext(browser, ORCAMENTO_CREDENTIALS, 'orcamento');
});

test.afterAll(async () => {
  await Promise.all([rec.close(), pre.close(), pcp.close(), com.close(), orc.close()]);
});

/** Botão de alternância do Deskflow: — → OK → Problema → N/A. */
async function marcar(page: Page, item: string, alvo: 'OK' | 'Problema' | 'N/A') {
  const botao = page.getByRole('dialog').locator(`[data-item="${item}"] button`);
  for (let i = 0; i < 4 && (await botao.innerText()).trim() !== alvo; i++) await botao.click();
  await expect(botao).toHaveText(alvo);
}

/** Ficha técnica: vem com Capa e Miolo; cria um "Marcador", exclui a Capa, preenche o Miolo. */
async function preencherFicha(page: Page, problemasArquivo = '') {
  const modal = page.getByRole('dialog');
  await expect(modal.locator('[data-elemento="Capa"]')).toBeVisible();
  await expect(modal.locator('[data-elemento="Miolo"]')).toBeVisible();
  await modal.getByLabel('Total de Páginas').fill('100');
  await modal.getByRole('button', { name: 'Adicionar elemento' }).click();
  await modal.getByLabel('Nome do elemento').last().fill('Marcador');
  await modal.getByRole('button', { name: 'Remover elemento Capa' }).click();
  await expect(modal.locator('[data-elemento="Capa"]')).toHaveCount(0);
  await modal.getByLabel('Páginas Miolo').fill('32');
  // cores: o menu fica aberto para marcar várias e fecha em Concluir
  const frente = modal.locator('[data-elemento="Miolo"]').getByRole('button', { name: 'Frente' });
  await frente.click();
  for (const cor of ['Ciano', 'Magenta', 'Amarelo']) await modal.getByRole('option', { name: cor }).click();
  await expect(modal.getByRole('listbox')).toBeVisible();
  await modal.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(modal.getByRole('listbox')).toHaveCount(0);
  await expect(frente).toHaveText(/3 selecionada/);
  if (problemasArquivo) await modal.getByLabel('Problemas no Arquivo').fill(problemasArquivo);
}

async function preencher(page: Page, paginas: 'OK' | 'Problema', obs = '') {
  const modal = page.getByRole('dialog');
  await expect(modal).toContainText('0/9 conferidos');
  await preencherFicha(page);
  for (const item of ['Formato final confere com o orçado', 'Cores (frente × verso) conferem', 'Papel confere', 'Sangria', 'Resolução das imagens', 'Fontes incorporadas / convertidas', 'Perfil de cor CMYK']) {
    await marcar(page, item, 'OK');
  }
  await marcar(page, 'Nº de páginas confere com o orçado', paginas);
  await modal.getByLabel('Prova impressa solicitada').check();
  if (obs) await modal.getByLabel('Observações').fill(obs);
  await modal.getByRole('button', { name: 'Concluir checklist' }).click();
  await expect(modal).toHaveCount(0);
}

async function decidir(page: Page, acao: string, campos: Record<string, string> = {}, comentario?: string) {
  await page.getByTestId('painel-pendencia').getByRole('button', { name: new RegExp(acao) }).click();
  const dialogo = page.getByRole('dialog');
  for (const [rotulo, valor] of Object.entries(campos)) {
    const campo = dialogo.getByLabel(rotulo);
    if ((await campo.evaluate((e) => e.tagName)) === 'SELECT') await campo.selectOption(valor);
    else await campo.fill(valor);
  }
  if (comentario) await dialogo.getByLabel(/Comentário/).fill(comentario);
  await dialogo.getByRole('button', { name: 'Confirmar' }).click();
  await expect(dialogo).toHaveCount(0);
}

test('recepção → fila → ficha → PCP (automático) → Comercial → Orçamento → Comercial → PCP aprova', async () => {
  const op = `E2E-${Date.now()}`;

  // Recepção
  const pRec = await rec.newPage();
  await pRec.goto('/recepcao');
  await pRec.getByLabel('Nº da OP *').fill(op);
  await pRec.getByLabel('Cliente *').selectOption({ label: CLIENTE_SEED });
  await pRec.getByLabel('Endereço de rede *').fill(`\\\\srv\\trabalhos\\${op}`);
  // o que realizar: várias opções do Banco Mestre › Serviços / Provas
  await pRec.getByRole('button', { name: 'O que realizar' }).click();
  for (const s of ['Prova Epson', 'Aprovação virtual (InSite)']) await pRec.getByRole('option', { name: s }).click();
  await pRec.getByRole('button', { name: 'Concluir', exact: true }).click();
  await pRec.getByRole('button', { name: 'Abrir OP' }).click();
  await expect(pRec.getByText(`OP ${op} enviada para a fila de checklist`)).toBeVisible();

  // Operador disponível assume na fila e preenche
  const pPre = await pre.newPage();
  await pPre.goto('/fila');
  const linha = pPre.locator(`[data-fila="${op}"]`);
  await expect(linha).toContainText(`\\\\srv\\trabalhos\\${op}`);
  await expect(linha.getByTestId('servicos-op')).toContainText('Prova Epson');
  await expect(linha.getByTestId('servicos-op')).toContainText('Aprovação virtual (InSite)');
  await linha.getByRole('button', { name: 'Assumir' }).click();
  await expect(pPre).toHaveURL(/preencher=1/);
  await preencher(pPre, 'Problema', 'arquivo com 28 páginas, orçado 32');
  await expect(pPre.getByText('Checklist concluído — enviado para conferência do PCP')).toBeVisible();
  await expect(pPre.getByTestId('painel-pendencia')).toContainText('Nº de páginas confere com o orçado');
  // a ficha concluída aparece na OP, em leitura, com os elementos como ficaram
  await expect(pPre.locator('[data-elemento="Miolo"]')).toBeVisible();
  await expect(pPre.locator('[data-elemento="Marcador"]')).toBeVisible();
  await expect(pPre.locator('[data-elemento="Capa"]')).toHaveCount(0);

  // PCP recebe automaticamente e envia ao Comercial
  const pPcp = await pcp.newPage();
  await pPcp.goto('/pendencias');
  await pPcp.locator('[data-coluna-setor="PCP"]').getByText(`OP ${op}`).click();
  await decidir(pPcp, 'Enviar ao Comercial', {}, 'Cliente orçou 32, arquivo veio com 28');

  // Comercial encaminha ao Orçamento
  const pCom = await com.newPage();
  await pCom.goto(pPcp.url());
  await decidir(pCom, 'Encaminhar ao Orçamento', {}, 'Refazer para 28 páginas');

  // Orçamento devolve ao Comercial com o orçamento revisado
  const pOrc = await orc.newPage();
  await pOrc.goto(pPcp.url());
  await decidir(pOrc, 'Devolver ao Comercial', { 'Condição *': 'Orçamento alterado', 'Nº do orçamento revisado': 'ORC-1-B', 'Novo valor (R$)': '1850,00' });
  await expect(pOrc.getByText(/ORC-1-B · R\$/)).toBeVisible();

  // Comercial devolve ao PCP com a condição
  await pCom.reload();
  await decidir(pCom, 'Devolver ao PCP', { 'Condição *': 'Alterou orçamento' }, 'Cliente aprovou o novo valor');
  await expect(pCom.getByTestId('painel-pendencia')).toContainText('Condição: Alterou orçamento');

  // PCP confere e aprova
  await pPcp.reload();
  await decidir(pPcp, 'Conferido com o orçamento');
  await expect(pPcp.getByText('Aprovado').first()).toBeVisible();
});
test('PCP reenvia para conferência da pré (dúvida) → volta à fila → concluída volta ao PCP', async () => {
  const op = `E2E-REV-${Date.now()}`;
  const criada = await abrirOp(rec.request, op);

  const pPre = await pre.newPage();
  await pPre.goto('/fila');
  await pPre.locator(`[data-fila="${op}"]`).getByRole('button', { name: 'Assumir' }).click();
  await preencher(pPre, 'Problema');

  // com o PCP (mesmo setor não executa na pré): não aparece na fila dele
  const pPcp = await pcp.newPage();
  await pPcp.goto('/fila');
  await expect(pPcp.locator(`[data-fila="${op}"]`)).toHaveCount(0);
  await pPcp.goto(`/checklists/${criada.id}`);
  await decidir(pPcp, 'Reenviar para conferência da Pré-impressão', {}, 'Confira as páginas em branco');

  // volta à fila como revisão, já com as respostas anteriores
  await pPre.goto('/fila');
  const linha = pPre.locator(`[data-fila="${op}"]`);
  await expect(linha).toContainText('revisão 2');
  await linha.getByRole('button', { name: 'Assumir' }).click();
  await expect(pPre.getByRole('dialog').locator('[data-item="Nº de páginas confere com o orçado"] button')).toHaveText('Problema');
  await marcar(pPre, 'Nº de páginas confere com o orçado', 'OK');
  await pPre.getByRole('dialog').getByRole('button', { name: 'Concluir checklist' }).click();
  await expect(pPre.getByText('Checklist concluído — enviado para conferência do PCP')).toBeVisible();
  await expect(pPre.getByTestId('painel-pendencia')).toContainText('Rodada 2 concluída — enviada para conferência');
});

/** Simula Ctrl+V de um print (PNG 1×1) na área de colar. */
async function colarPrint(page: Page) {
  await page.getByRole('button', { name: 'Colar print' }).first().evaluate((zona) => {
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'print.png', { type: 'image/png' }));
    zona.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
}

test('print colado na ficha (Ctrl+V) aparece para o PCP na OP', async () => {
  const op = `E2E-IMG-${Date.now()}`;
  const criada = await abrirOp(rec.request, op);
  const pPre = await pre.newPage();
  await pPre.goto('/fila');
  await pPre.locator(`[data-fila="${op}"]`).getByRole('button', { name: 'Assumir' }).click();
  const modal = pPre.getByRole('dialog');
  await modal.getByLabel('Elemento do print').selectOption('Capa');
  await modal.getByLabel('Legenda do print').fill('Verniz localizado');
  await colarPrint(pPre);
  await expect(modal.locator('[data-imagem="Verniz localizado"]')).toContainText('Capa · Verniz localizado');

  const pPcp = await pcp.newPage();
  await pPcp.goto(`/checklists/${criada.id}`);
  const figura = pPcp.locator('[data-imagem="Verniz localizado"]');
  await expect(figura).toBeVisible();
  // a imagem carrega de fato (cookie de login vai no <img>)
  await expect.poll(() => figura.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  // PCP não remove print de outro setor
  await expect(figura.getByRole('button', { name: /Remover/ })).toHaveCount(0);
});

test('checklist concluído errado: a pré corrige com motivo e a correção aparece na linha do tempo', async () => {
  const op = `E2E-COR-${Date.now()}`;
  const criada = await abrirOp(rec.request, op);
  const pPre = await pre.newPage();
  await pPre.goto('/fila');
  await pPre.locator(`[data-fila="${op}"]`).getByRole('button', { name: 'Assumir' }).click();
  await preencher(pPre, 'OK');

  await pPre.goto(`/checklists/${criada.id}`);
  await pPre.getByRole('button', { name: 'Corrigir checklist' }).click();
  const modal = pPre.getByRole('dialog');
  await modal.getByLabel('Páginas Miolo').fill('28');
  await modal.getByLabel('Motivo da correção *').fill('contei errado as páginas do miolo');
  await modal.getByRole('button', { name: 'Salvar correção' }).click();
  await expect(modal).toHaveCount(0);
  const painel = pPre.getByTestId('painel-pendencia');
  await expect(painel).toContainText('Checklist corrigido (rodada 1)');
  await expect(painel).toContainText('Alterado: Elemento Miolo');
  await expect(pPre.locator('[data-elemento="Miolo"]').getByLabel('Páginas Miolo')).toHaveValue('28');
});

test('alteração do cliente: recepção registra REV1 → quadro → pré assume, executa e descreve → aparece na OP', async () => {
  const op = `E2E-ALT-${Date.now()}`;
  const criada = await abrirOp(rec.request, op);

  const pRec = await rec.newPage();
  await pRec.goto('/recepcao');
  const painel = pRec.getByTestId('registrar-alteracao');
  await painel.getByLabel('OP *').fill(op);
  await painel.getByRole('button', { name: new RegExp(`OP ${op}`) }).click();
  await expect(painel.getByTestId('proxima-rev')).toHaveText('será a REV1');
  await painel.getByLabel('Páginas do item 1').fill('5');
  await painel.getByLabel('Descrição do item 1').fill('trocar a foto do topo');
  await painel.getByRole('button', { name: '+ item' }).click();
  await painel.getByLabel('Páginas do item 2').fill('12-14');
  await painel.getByLabel('Descrição do item 2').fill('corrigir texto');
  await painel.getByRole('button', { name: 'Registrar alteração' }).click();
  await expect(pRec.getByText(`OP ${op}: REV1 registrada`)).toBeVisible();

  const pPre = await pre.newPage();
  await pPre.goto('/alteracoes');
  const cartao = pPre.locator(`[data-alteracao="${op}-REV1"]`);
  await expect(cartao).toHaveAttribute('data-alerta', 'ok');
  await cartao.click();
  const modal = pPre.getByTestId('executar-alteracao');
  await modal.getByRole('button', { name: 'Assumir' }).click();
  await expect(pPre.locator('[data-coluna-alteracao="EM_EXECUCAO"]').locator(`[data-alteracao="${op}-REV1"]`)).toBeVisible();
  await pPre.locator(`[data-alteracao="${op}-REV1"]`).click();
  await modal.getByLabel('Feito: trocar a foto do topo').check();
  await modal.getByLabel('Nota: corrigir texto').fill('cliente vai mandar o texto novo');
  await modal.getByLabel(/O que foi realizado/).fill('Trocada a foto da p.5');
  await modal.getByRole('button', { name: 'Concluir alteração' }).click();
  await expect(pPre.locator('[data-coluna-alteracao="CONCLUIDA"]').locator(`[data-alteracao="${op}-REV1"]`)).toBeVisible();

  await pPre.goto(`/checklists/${criada.id}`);
  const historico = pPre.getByTestId('alteracoes-op');
  await expect(historico).toContainText('REV1');
  await expect(historico).toContainText('Trocada a foto da p.5');
  await expect(historico).toContainText('cliente vai mandar o texto novo');
});

test('"Problemas no arquivo" segue para o PCP junto com a ficha; Admin/Gestor exclui a OP', async ({ page }) => {
  const op = `E2E-FICHA-${Date.now()}`;
  const criada = await abrirOp(rec.request, op);
  const pPre = await pre.newPage();
  await pPre.goto('/fila');
  await pPre.locator(`[data-fila="${op}"]`).getByRole('button', { name: 'Assumir' }).click();
  const modal = pPre.getByRole('dialog');
  await preencherFicha(pPre, 'Fonte não incorporada na capa');
  // salvar e continuar depois: reabrindo, a ficha volta como foi salva
  await modal.getByRole('button', { name: 'Salvar Ficha Técnica' }).click();
  await expect(pPre.getByText('Ficha técnica salva')).toBeVisible();
  await modal.getByRole('button', { name: 'Cancelar' }).click();
  await pPre.getByRole('button', { name: 'Preencher checklist' }).click();
  await expect(modal.locator('[data-elemento="Marcador"]')).toBeVisible();
  await expect(modal.getByLabel('Problemas no Arquivo')).toHaveValue('Fonte não incorporada na capa');
  for (const item of ['Formato final confere com o orçado', 'Nº de páginas confere com o orçado', 'Cores (frente × verso) conferem', 'Papel confere', 'Sangria', 'Resolução das imagens', 'Fontes incorporadas / convertidas', 'Perfil de cor CMYK']) {
    await marcar(pPre, item, 'OK');
  }
  await modal.getByRole('button', { name: 'Concluir checklist' }).click();
  await expect(pPre.getByTestId('painel-pendencia')).toContainText('Problemas no arquivo: Fonte não incorporada na capa');

  // admin (contexto padrão) exclui a OP
  page.on('dialog', (d) => d.accept());
  await page.goto(`/checklists/${criada.id}`);
  await page.getByRole('button', { name: 'Excluir OP' }).click();
  await expect(page).toHaveURL(/\/checklists$/);
  await expect(page.getByText(`OP ${op}`)).toHaveCount(0);
});