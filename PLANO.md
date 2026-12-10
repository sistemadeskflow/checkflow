# Plano — Sistema de Checklist Dinâmico com Tramitação entre Setores

Sistema independente, nos mesmos moldes do Deskflow (`C:\projetos\deskflow`): mesma stack,
mesma organização de módulos, mesmo login/acesso, mesmo padrão de auditoria e tempo real.
O que muda é o domínio: **checklist dinâmico + pendência que tramita entre setores**.

---

## 1. Arquitetura (herdada do Deskflow)

| Camada | Deskflow | Checklist |
|---|---|---|
| Monorepo | npm workspaces `apps/*`, `concurrently` | igual |
| API | NestJS 11, `ValidationPipe` whitelist, prefixo `/api`, Swagger fora de produção | igual, porta **3011** |
| Banco | PostgreSQL + Prisma 6, migrations versionadas, `seed.ts` | banco próprio `checklist`, mesmo padrão |
| Auth | JWT em cookie `access_token` httpOnly, bcrypt, `JwtAuthGuard` + `RolesGuard`, `@Roles`, `@CurrentUser` | copiado tal qual |
| Acesso | `AcessosService` (Admin/PCP total; setor próprio = EXECUTAR; `AcessoSetor` VISUALIZAR/EXECUTAR) | igual — vira a base de "quem pode agir na pendência" |
| Tempo real | `RealtimeGateway` socket.io, salas `user:{id}` / `kanban:{sectorId}` | salas `user:{id}`, `setor:{id}`, `checklist:{id}` |
| Rastro | `AuditLog` com `actorName`/`entitySnapshot` | igual + histórico próprio da pendência (tramitações) |
| Web | Next 16 App Router, React Query, Tailwind 4, `AppShell`/`Sidebar`/`TopBar`, tema, `sonner` | igual, porta **3010** |
| Testes | Jest (service spec com banco), Playwright e2e | igual |
| Deploy | `DEPLOY.md` (backup → `migrate deploy` → build → restart, expand/contract) | igual |

Portas diferentes (3010/3011) para rodar lado a lado com o Deskflow na mesma máquina.

### Estrutura de pastas

```
C:\projetos\checklist
├─ package.json                (workspaces, scripts dev/build)
├─ DEPLOY.md
└─ apps
   ├─ api
   │  ├─ prisma/ schema.prisma, migrations/, seed.ts
   │  └─ src
   │     ├─ main.ts, app.module.ts
   │     ├─ config/            jwt.config.ts
   │     ├─ core/prisma/       prisma.service, prisma-errors
   │     ├─ common/            guards/, decorators/
   │     └─ modules
   │        ├─ auth            (copiado)
   │        ├─ users           (copiado, ajustado)
   │        ├─ setores         (copiado de sectors)
   │        ├─ acessos         (copiado)
   │        ├─ audit-log       (copiado)
   │        ├─ notificacoes    (copiado de notifications)
   │        ├─ realtime        (copiado, salas novas)
   │        ├─ settings        (copiado, SMTP opcional)
   │        ├─ modelos         NOVO — modelos de checklist dinâmicos + versões
   │        ├─ checklists      NOVO — instâncias, rodadas, preenchimento
   │        ├─ pendencias      NOVO — abertura, tramitação, efeitos
   │        ├─ fluxo           NOVO — cadastro das ações/transições entre setores
   │        └─ painel          NOVO — indicadores (pendências por setor, tempo parado)
   └─ web
      ├─ app/ login, page (caixa de entrada), checklists/, checklists/[id],
      │       pendencias/, configuracoes/{usuarios,setores,modelos,fluxo,geral,auditoria}
      ├─ components/ AppShell, Sidebar, TopBar, NotificationBell, checklist/, pendencia/
      └─ lib/ api.ts, auth.tsx, socket.ts, hooks.ts, types.ts, theme.tsx
```

---

## 2. Modelo de domínio

### 2.1 Checklist dinâmico

Evolução do `ChecklistTemplate` do Deskflow, com duas correções de projeto:

1. **Versão do modelo**: no Deskflow, editar um modelo já usado obriga a "ignorar remoção
   silenciosamente". Aqui, cada publicação gera uma `ModeloVersao` congelada; a instância
   aponta para a versão. Editar = nova versão. O histórico nunca fica inconsistente.
2. **Item de conferência (orçado × encontrado)**: é o tipo que detecta sozinho "não bateu com
   o orçamento". Ao criar o checklist, informa-se o valor orçado (ex.: 32 páginas, 4×4 cores,
   couché 150g). A pré-impressão informa o encontrado no arquivo. Se os dois forem diferentes,
   o item vira PROBLEMA automaticamente.

Tipos de item: `BOOLEAN`, `TEXTO`, `NUMERO`, `STATUS` (OK/PROBLEMA/NA), `SELECAO` (opções),
`CONFERENCIA` (orçado × encontrado).
Cada item tem: seção, ícone, obrigatório, ordem, e a flag **`geraPendencia`** (se o item
fechar como PROBLEMA, a pendência é aberta).

### 2.2 Instância e rodadas

- **Checklist**: vinculado a uma referência (OP, cliente, descrição, nº do orçamento).
  Status: `RASCUNHO → EM_PREENCHIMENTO → APROVADO | COM_PENDENCIA → ENCERRADO`.
- **Rodada**: cada vez que o checklist é refeito (revisão pedida pelo PCP ou chegada de
  arquivo novo), abre-se uma rodada nova. As respostas anteriores ficam preservadas, o que dá
  um histórico do tipo "rodada 1: 28 páginas ≠ 32 orçadas; rodada 2: arquivo novo, OK".
  Uma rodada nova já vem pré-preenchida com a anterior, para refazer só o necessário.

### 2.3 Pendência e tramitação (o coração do pedido)

- **Pendência**: aberta automaticamente quando uma rodada é concluída com item `geraPendencia`
  em PROBLEMA, ou manualmente por alguém do setor. Guarda o **setor responsável atual**, o status,
  o motivo e os itens divergentes.
- **AcaoFluxo** (cadastrável pelo admin): é uma transição de estado. Define:
  - em qual setor ela aparece (setor de origem) e em qual status da pendência;
  - para qual setor a pendência vai e com qual status;
  - se exige comentário ou campos extras (ex.: "novo valor do orçamento");
  - o **efeito** que dispara.
- **Efeitos** (conjunto fixo no código, padrão Strategy: uma classe por efeito):
  - `NENHUM`: apenas move a pendência;
  - `REABRIR_CHECKLIST`: abre uma nova rodada para o setor de destino refazer;
  - `AGUARDAR_ARQUIVO`: a pendência fica parada até alguém registrar "arquivo recebido";
  - `ALTERAR_ORCAMENTO`: grava o orçamento revisado (nº/valor) e atualiza os valores orçados
    dos itens de conferência;
  - `ACEITAR_DIVERGENCIA`: marca os itens divergentes como aceitos, com justificativa;
  - `RESOLVER` / `CANCELAR`: encerra a pendência e libera ou encerra o checklist.
- **Tramitacao**: registro imutável de cada ação (quem, quando, de qual setor, para qual setor,
  comentário, dados). É a linha do tempo exibida na tela.

Assim os **setores e os caminhos são dados**, e não código. O **comportamento** (efeitos) é
código testado.

### 2.4 Fluxo do exemplo (vem no seed como padrão)

```
Pré-impressão conclui checklist
   │  item "Nº de páginas": orçado 32 ≠ encontrado 28  → PROBLEMA (geraPendencia)
   ▼
[PENDÊNCIA ABERTA → setor PCP]
   ├─ "Pedir revisão do checklist" ──► Pré-impressão  (efeito REABRIR_CHECKLIST)
   │        └─ nova rodada concluída OK → pendência RESOLVIDA
   │        └─ ainda divergente        → volta ao PCP
   ├─ "Encaminhar ao Comercial" ─────► Comercial      (efeito NENHUM, comentário obrigatório)
   │        ├─ "Virá novo arquivo" ──► Pré-impressão  (AGUARDAR_ARQUIVO)
   │        │        └─ "Arquivo recebido" → REABRIR_CHECKLIST (nova rodada)
   │        ├─ "Seguir com o arquivo — alterar orçamento" ─► PCP (ALTERAR_ORCAMENTO: nº/valor novo)
   │        │        └─ PCP "Liberar" → RESOLVIDA, checklist APROVADO
   │        └─ "Devolver ao PCP" ────► PCP
   └─ "Aceitar divergência" ─────────► RESOLVIDA      (ACEITAR_DIVERGENCIA, justificativa)
```

### 2.5 Esboço do schema Prisma (só o que é novo)

```prisma
enum Role            { ADMIN GESTOR USUARIO }            // GESTOR ≈ PCP do Deskflow
enum TipoItem        { BOOLEAN TEXTO NUMERO STATUS SELECAO CONFERENCIA }
enum StatusChecklist { RASCUNHO EM_PREENCHIMENTO APROVADO COM_PENDENCIA ENCERRADO }
enum StatusPendencia { ABERTA AGUARDANDO_ARQUIVO EM_REVISAO RESOLVIDA CANCELADA }
enum EfeitoAcao      { NENHUM REABRIR_CHECKLIST AGUARDAR_ARQUIVO ALTERAR_ORCAMENTO
                       ACEITAR_DIVERGENCIA RESOLVER CANCELAR }

model Modelo        { id, nome, setorPreenchimentoId, ativo, versoes ModeloVersao[] }
model ModeloVersao  { id, modeloId, numero, publicadaEm, itens ModeloItem[]   @@unique([modeloId, numero]) }
model ModeloItem    { id, versaoId, secao?, icone?, rotulo, tipo, ordem, obrigatorio,
                      opcoes Json?, geraPendencia Boolean, tolerancia Decimal? }

model Checklist     { id, codigo (sequencial), versaoId, referencia (OP), cliente, descricao,
                      orcamentoNumero?, orcamentoValor?, status, criadoPorId, criadoEm,
                      rodadas Rodada[], pendencias Pendencia[] }
model Rodada        { id, checklistId, numero, setorId, iniciadaEm, concluidaEm?, concluidaPorId?,
                      motivo?, respostas Resposta[]   @@unique([checklistId, numero]) }
model Resposta      { id, rodadaId, itemId, valor String?, valorOrcado String?, divergente Boolean,
                      aceito Boolean @default(false), observacao? }

model Pendencia     { id, checklistId, rodadaOrigemId, setorAtualId, status, motivo,
                      abertaEm, resolvidaEm?, tramitacoes Tramitacao[] }
model AcaoFluxo     { id, nome, setorOrigemId, statusOrigem StatusPendencia[], setorDestinoId?,
                      statusDestino, efeito, exigeComentario, campos Json?, ordem, ativo }
model Tramitacao    { id, pendenciaId, acaoId?, autorId, autorNome, setorDeId, setorParaId?,
                      statusDe, statusPara, comentario?, dados Json?, criadaEm }
// + User, Setor, AcessoSetor, AuditLog, Notificacao, AppSettings copiados do Deskflow
```

---

## 3. Regras de permissão

- **Admin**: tudo, incluindo configurações (usuários, setores, modelos, fluxo).
- **Gestor**: vê todos os setores, cria checklists e age em qualquer pendência (equivale ao PCP do Deskflow).
- **Usuário**: age apenas nas pendências cujo `setorAtual` é o setor dele ou um setor com acesso
  EXECUTAR em `AcessoSetor`, e só vê os setores com VISUALIZAR.
- As ações oferecidas na tela vêm de `GET /pendencias/:id/acoes`, filtradas por setor atual,
  status e nível de acesso. O `POST /pendencias/:id/acoes/:acaoId` revalida tudo no servidor
  (nunca confiar no botão).
- Toda tramitação roda numa transação, com checagem otimista de versão (`updatedAt`/`versao`)
  para que dois setores não ajam ao mesmo tempo sobre a mesma pendência.

---

## 4. Telas

| Rota | Conteúdo |
|---|---|
| `/login` | igual ao Deskflow (cartões de usuário + senha) |
| `/` Caixa de entrada | pendências do meu setor, ordenadas por tempo parado; contadores |
| `/checklists` | lista com filtros (status, setor, cliente, OP, período) e botão "Novo" |
| `/checklists/[id]` | cabeçalho (OP, orçamento) · preenchimento da rodada atual (componente evoluído do `ChecklistFields`) · abas de rodadas anteriores · painel da pendência com **linha do tempo** e **botões de ação** |
| `/pendencias` | quadro por setor (colunas = setores, cards = pendências), atualizado em tempo real |
| `/configuracoes/modelos` | editor de modelo (seções, itens, tipos, arrastar para ordenar com dnd-kit), publicar versão |
| `/configuracoes/fluxo` | cadastro das ações (origem → destino, efeito, campos) + diagrama de visualização |
| `/configuracoes/usuarios`, `setores`, `geral`, `auditoria` | copiados do Deskflow |

Notificações: ao tramitar, notifica os usuários do setor de destino (sino + socket + e-mail
opcional, reaproveitando `MailService` / `AppSettings` do Deskflow).

---

## 5. Fases de implementação

Cada fase termina com testes verdes e algo utilizável.

**F0 — Esqueleto (copiar infraestrutura)**
Monorepo, Nest, Next, Prisma, auth, users, setores, acessos, audit-log, notificações, realtime,
settings, AppShell/Sidebar/TopBar/tema. Seed: admin + setores Pré-impressão, PCP e Comercial.
✔ Critério: login funciona, CRUD de usuários/setores funciona, e os e2e `login` e
`role-permission` adaptados passam.

**F1 — Modelos dinâmicos**
Módulo `modelos`: CRUD, editor de itens, publicar versão, os 6 tipos de item.
✔ Critério: editar um modelo já usado cria a versão 2 sem alterar as instâncias da versão 1
(teste de service).

**F2 — Checklists e rodadas**
Criar checklist (escolher modelo + OP + orçado), preencher, salvar rascunho, concluir rodada,
detecção automática de divergência em `CONFERENCIA`.
✔ Critério: concluir com 32≠28 marca a resposta como divergente e o checklist como
COM_PENDENCIA (teste).

**F3 — Pendências e tramitação**
Abertura automática, `AcaoFluxo`, executor de ações com os efeitos (Strategy), linha do
tempo, seed do fluxo do exemplo.
✔ Critério: o e2e Playwright percorre o fluxo completo do item 2.4 (Pré-impressão → PCP →
Comercial "alterar orçamento" → PCP libera → APROVADO), com 3 usuários de setores
diferentes, e um usuário sem acesso recebe 403.

**F4 — Tempo real e caixa de entrada**
Salas de socket, sino de notificações, quadro `/pendencias`, e-mail opcional.
✔ Critério: tramitar em uma aba faz o card aparecer na outra sem recarregar.

**F5 — Painel e relatórios**
Pendências abertas por setor, tempo médio parado em cada setor, motivos mais frequentes
(itens que mais divergem), exportação CSV.

---

## 6. Decisões tomadas (27/11/2026)

1. **Fluxo configurável**: ações cadastráveis em Configurações › Fluxo; efeitos fixos no código.
2. **Independente do Deskflow**: banco próprio (`checklist`), OP/cliente digitados no checklist.
3. **Arquivo novo**: só registra o evento e o nome/caminho (campo `arquivo` da ação), sem upload.
4. **Perfis**: Admin / Gestor / Usuário + acesso por setor (VISUALIZAR/EXECUTAR).
5. **Idioma**: só pt-BR (sem a estrutura de tradução do Deskflow).
6. **Layout**: o mesmo do Deskflow (AppShell, Sidebar, TopBar, cores e tema claro/escuro).

Ajustes feitos na implementação em relação ao esboço acima:
- `EfeitoAcao.NENHUM` virou `ENCAMINHAR`; `StatusChecklist` não tem `RASCUNHO` (a rodada aberta
  já é o rascunho — "Salvar rascunho" grava sem concluir); checklist cancelado = `CANCELADO`.
- A pendência é aberta automaticamente ao concluir uma rodada com problema (não manualmente).
- Listas de checklists e o quadro de pendências são visíveis a todos os usuários logados; a
  permissão por setor vale para **agir** (preencher a rodada, executar ação).
- E-mail (SMTP) ficou fora por ora — avisos são notificações internas em tempo real.

## 7. Estado atual (revisão de 27/11/2026)

Processo definido pelo usuário, que substitui as seções 2.1/2.2 onde divergirem:

1. **Recepção** (`/recepcao`, layout da recepção do Deskflow): recepcionista cadastra nº da OP,
   cliente (cadastro de clientes do Deskflow) e endereço de rede. OP duplicada é recusada.
2. **Fila de checklists** (`/fila`): a OP fica disponível para o setor que preenche; um operador
   disponível clica **Assumir** (ninguém mais preenche enquanto for dele; "Devolver à fila" libera).
3. **Preenchimento** igual ao Deskflow: modal do gate (`ChecklistFields` + `StatusToggle` de
   alternância), itens Sim/Não, Texto e OK/Problema/N-A por seção. Cadastro em
   Configurações › Checklists na mesma tela do Deskflow (versão nova ao editar um já usado).
4. **Problema** em item OK/Problema/N-A abre a pendência, que tramita pelo fluxo configurável.
5. **Avisar cliente** extraído do Deskflow: contatos do cliente, modelos de mensagem com gatilho
   (Aviso de problema / Aviso de situação; tokens {cliente} {op} {situacao} {mensagem}),
   WhatsApp (wa.me) e e-mail (SMTP em Configurações Gerais), histórico na OP.
   Também na ficha técnica (igual ao Deskflow): em Observações, com "Ajuste Feito no Arquivo" ou
   "Problemas no Arquivo" preenchido aparece "Avisar cliente" (modelo Aviso de problema, a pessoa
   marca quais dos dois textos entram); funciona no preenchimento e na ficha já concluída.
6. **Orçado / JDF**: botão "Buscar dados do JDF" desativado ("em breve"), apontando para
   `\\metrics01\Metrics\RunningVersion\Server\bin\JDF`. Os dados devem entrar em
   `ValorOrcado`/`Resposta.valorOrcado` (já existem) para cruzar com o preenchido.

Migração `20261127150000_recepcao_fila_clientes_avisos` converteu os dados sem apagar: cliente
texto → cadastro; itens de tipos removidos → Texto (valores e orçado preservados).

Verificação: `npm test` (apps/api) 18 testes; `npx playwright test` (apps/web) 7 testes,
incluindo recepção → fila → assumir → preencher → PCP → Comercial → PCP pela interface.

**Ficha técnica (27/11/2026, 2ª revisão)**: o "checklist dinâmico" pedido é a **Ficha Técnica do
Deskflow** (o "Check-List Pré-Impressão"): Dados Técnicos com **Elementos do Trabalho dinâmicos**
(Capa e Miolo por padrão; adicionar, excluir, reordenar; tamanho, sangria, páginas, cores
frente×verso do Banco Mestre, observação), Acabamentos Especiais, Modo de Aprovação, Observações
e Assinaturas — modelos `FichaTecnica` / `ElementoFicha` / `MasterDataItem` (migration
`20261127180000_ficha_tecnica_banco_mestre`, com os padrões do Banco Mestre do Deskflow).
O operador preenche a ficha no modal da fila ("Salvar Ficha Técnica" guarda; "Concluir" fecha a
rodada e guarda uma cópia da ficha em `Rodada.fichaSnapshot`). "Problemas no Arquivo"
preenchido abre pendência. Os itens OK/Problema/N-A do cadastro viraram a seção opcional
"Conferência" no fim da ficha.

**Exclusão**: OP pode ser excluída por Admin/Gestor (apaga ficha, rodadas, pendências);
checklist com OPs só é excluído pelo Admin, com confirmação mostrando quantas OPs vão junto
(antes o servidor recusava e a tela não deixava isso claro).

Verificação: `npm test` (apps/api) 23 testes; `npx playwright test` (apps/web) 8 testes.

**Fluxo de conferência (27/11/2026, 3ª revisão)**: todo checklist concluído vai
**automaticamente para o PCP** (setor de conferência do modelo) conferir com o orçamento no ERP,
com ou sem problema. Fluxo padrão (`apps/api/prisma/fluxo-padrao.ts`, editável em
Configurações › Fluxo):
- PCP: Conferido com o orçamento — aprovar · Reenviar para conferência da Pré-impressão
  (dúvida; volta para a fila) · Enviar ao Comercial · Cancelar OP
- Comercial: Encaminhar ao Orçamento · Devolver ao PCP com **Condição** (lista: Alterou
  orçamento, Cliente aprovou como está, Seguir com o arquivo, Outra) + nº/valor do orçamento
  revisado (opcionais) · Virá novo arquivo
- Orçamento (setor novo, usuário orcamento@checklist.local): Devolver ao Comercial com
  condição + orçamento revisado
- Pré: Arquivo recebido
Campos de ação ganharam o tipo **lista de opções**. Revisão concluída volta ao PCP (não aprova
sozinha). Testes: API 24, interface 8.

**Pendente**: integração JDF; painel de indicadores (F5).

## 8. Como rodar

```powershell
cd C:\projetos\checklist
npm install
cd apps\api
npx prisma migrate deploy      # cria/atualiza o banco `checklist`
npx prisma db seed             # setores, usuários (senha 123456), modelo e fluxo padrão
npm run db:test                # prepara o banco `checklist_test` (testes)
cd ..\..
npm run dev                    # API :3011  ·  web http://localhost:3010
```

## 9. Prints, orçado (JDF do Metrics) e correção — 27/11/2026

- **Prints na OP**: colar com Ctrl+V (ou arrastar/escolher) na seção "Prints / imagens" do preenchimento e da OP; legenda + elemento. Tabela `imagens_checklist` (bytea, até 8 MB, tipo pelos bytes PNG/JPG/WebP/GIF). Todos veem; remove quem enviou ou Admin/Gestor. `GET/POST/DELETE /checklists/:id/imagens`.
- **Orçado × Ficha** (opção 1 — só comparação): `POST /checklists/:id/orcado` lê `M3Job{OP}.jdf` (parser em `dominio/jdf.ts`, fast-xml-parser) e guarda a cópia em `checklists.orcadoJdf`; a comparação roda na tela (`web/lib/orcado.ts`), ao vivo durante a edição. Cruza cliente, formato fechado, encadernação, total de páginas, páginas/cores por elemento (miolo em cadernos é somado), verniz; papel, lombada, tiragem, prazo e contato são informativos. Hot/relevo/faca/laminação não vêm no JDF.
- **Formato fechado do JDF** (01/12): em capa dura o `Dimensions` do produto final é o papelão da capa (P26934: 268×210; miolo/arquivo 272×204). Agora cada parte traz o `formato` (TrimSize) e o formato fechado é o do miolo quando o do produto não bate com nenhum miolo; se bate (vários modelos) ou não há miolo, fica o do produto. Conferido nos 57 JDFs: corrige as capas duras P25421, P25450, P25451, P26706, P26722, P26723, P26734, P26934; kit P26727 passa de 100×150 (kit) a 105×150 (1º miolo). OP já lida: "Atualizar do Metrics".
- **FSC** (01/12): o JDF do Metrics não tem campo de certificação — FSC só vem no nome do trabalho (`CustomerJobName`/`DescriptiveName`: "FSC - LIVRO…", "… - FSC"; ex. P26934, P26695, P26733, P26734, R09276). `lerJdf` devolve `fsc` (FSC como palavra; "MSC" não conta); a tela mostra faixa fixa no Orçado × Ficha: verde "OP FSC" ou cinza "OP não é FSC". Leituras antigas decidem pelo nome guardado.
- **Pasta dos JDF**: Configurações › Geral (Admin) → `app_settings.jdfDir`, com "Testar pasta". Prioridade: configuração > `JDF_DIR` do .env > `\\metrics01\Metrics\RunningVersion\Server\bin\JDF`.
- **Corrigir ficha** (checklist concluído): botão "Corrigir ficha" no cabeçalho da OP — quem executa no setor da rodada (inclusive com a OP aprovada) ou Admin/Gestor; cancelada não. `PUT /checklists/:id/correcao` regrava ficha + respostas da última rodada e o snapshot, sem mexer no fluxo; motivo obrigatório + o que mudou vão para a tramitação ("Checklist corrigido (rodada N)") e auditoria (`CHECKLIST_CORRIGIDO`).
  **Histórico de correções** (`CorrecaoChecklist`): cada correção guarda autor, data, motivo, as mudanças campo a campo com valor antigo → novo (nomes do Banco Mestre, elementos e itens da conferência) e a ficha + respostas inteiras de antes. Aparece na página da OP (`HistoricoCorrecoes`).

## 10. O que realizar (recepção) — 28/11/2026

- Banco Mestre ganhou a categoria **SERVICO** ("Serviços / Provas"), com as opções iniciais: Prova, Prova Epson, Prova dupla, Prova montada, Prova solta, Prova no papel da OP, Aprovação virtual (InSite). Cadastro em Banco Mestre ou direto no campo ("Novo...").
- Recepção: campo "O que realizar" (múltipla escolha) → `checklists.servicosIds`. Aparece em etiquetas na fila, no cabeçalho da OP e no preenchimento. Quem abriu a OP, Admin ou Gestor altera depois (`PUT /checklists/:id/servicos`, auditoria `SERVICOS_ALTERADOS`).
- Correção junto: criar ação em Configurações › Fluxo dava erro (o DTO de criação não aceitava `ativo`).

## 11. Alterações do cliente (REV1, REV2…) — Fase 1 IMPLEMENTADA (28/11/2026)

Problema: depois do checklist o cliente manda alterações em vários dias (1 página, várias, várias versões) e hoje não há registro nem controle.

### Modelo
- `AlteracaoOp` — uma revisão da OP: `numero` (REV n, sequencial por OP), `recebidaEm` (pode ser retroativa), `canal` (e-mail, WhatsApp, link/FTP, pessoalmente), `enderecoRede` (pasta da revisão; sugere `{pasta da OP}\REVn`), `observacao`, `status` (RECEBIDA → EM_EXECUCAO → CONCLUIDA | CANCELADA | SUBSTITUIDA), `registradaPor`, `responsavel`/`assumidaEm`, `concluidaPor`/`concluidaEm`, `resultado` (o que foi feito), `prazo` opcional.
- `ItemAlteracao` — o que o cliente pediu, por linha: `paginas` ("5", "12-14", "capa"), `descricao`, `feito`, `nota` do arte-final.
- Prints: reaproveita `imagens_checklist` com `alteracaoId` opcional (colar o e-mail/print da alteração).
- "Substitui a anterior": cliente reenviou tudo → REV anterior pendente vira SUBSTITUIDA.

### Telas
1. **Recepção** — painel "Registrar alteração" ao lado de "Nova Ordem de Produção", mesmo estilo: buscar OP existente → mostra "será a REV n" e as revisões em aberto; recebida em, canal, pasta da revisão, itens (página + descrição, várias linhas), observação, colar print.
2. **Quadro de alterações** (menu novo) — colunas Recebidas · Em execução · Concluídas (últimos 7 dias). Cartão: OP, cliente, REVn, nº de itens/páginas, há quanto tempo, prazo, quem pegou. Arte-final: Assumir → marca itens feitos com nota → Concluir descrevendo o que foi realizado. Tempo real como a fila.
3. **OP** — seção "Alterações": linha do tempo REV1, REV2… (pedido × o que foi feito, quem, quando).

### Fluxo / regras
- Registra: recepção, Admin, Gestor. Executa: quem executa no setor da pré-impressão. Todos veem.
- Nova alteração avisa o setor da pré (notificação + quadro em tempo real). REVs da mesma OP executadas em ordem (REV2 não conclui antes da REV1, salvo substituída).
- Auditoria em tudo; contagem de REVs/páginas por OP e cliente (base para cobrar alteração extra).

### Fases
- F1: modelo, API, painel da recepção, quadro, seção na OP, testes.
- F2 (opcional): ao concluir, enviar ao PCP/prova pelo fluxo; avisar cliente (modelos de mensagem); indicadores.

**Decisões do usuário (28/11):** qualquer pessoa logada registra (recepção e pré); só a pré executa; PCP não é avisado; sem prazo — alerta visual pelo tempo aguardando (amarelo na metade, vermelho após `alertaAlteracaoHoras`, padrão 3 h, em Configurações › Geral); a alteração NÃO mexe no status da OP (aprovada = bateu com o orçamento; a OP segue em produção — prova de cor, retorno do cliente…).

**Implementado:** tabelas `alteracoes_op` / `itens_alteracao`, `imagens_checklist.alteracaoId`; API `/alteracoes` (quadro, registrar, assumir, liberar, progresso, concluir, cancelar) + `/checklists/:id/alteracoes`; REVs concluem em ordem; item não feito exige nota; "substitui anteriores" marca as não assumidas como SUBSTITUIDA. Telas: painel "Registrar alteração" na Recepção (ao lado da Nova OP), menu "Alterações do cliente" (quadro com alerta), seção na OP.

**Simplificado (30/11):** no registro, a lista "O que o cliente pediu" (itens página + descrição) saiu — quem recebe nem sempre sabe o que muda. Fica um campo "Descrição / observações" de 3 linhas, opcional (com colar print). `itens` virou opcional na API; REVs antigas com itens continuam mostrando a lista e o arte-final ainda marca feito/nota nelas. Cartão do quadro e histórico da OP mostram a descrição.

**Concluídas somem do quadro (30/11):** ficam visíveis por `AppSettings.diasConcluidasAlteracao` dias (padrão 7, 1–90, em Configurações › Geral › Quadro de alterações). Depois continuam no **histórico**: botão "Ver mais antigas / filtrar" na coluna Concluídas abre `HistoricoAlteracoes` — `GET /alteracoes/historico?q=&de=&ate=&status=` (concluídas, canceladas e substituídas; busca em OP, cliente, descrição, itens e o que foi feito; período pela data de recebimento; até 200, mais recentes primeiro). Clicar abre a alteração completa.
## 12. Pastas na rede (30/11/2026)

- Configurações › Geral › "Pastas na rede" (Admin): `app_settings.pastaTrabalhos` e `pastaAlteracoes`.
- Recepção: o endereço da OP se monta sozinho = pasta-base + nº da OP (ou `{op}` no meio), editável; a API faz o mesmo se vier em branco.
- Alterações: pasta da REV = `pastaAlteracoes` com `{op}`/`{rev}` (sem eles, `\{op}\REV{n}` no fim); em branco, pasta da OP + `\REVn`.
- Regra única em `apps/api/src/modules/checklists/dominio/pasta-trabalho.ts` (cópia em `apps/web/lib/pasta-trabalho.ts`).
- Ficha técnica: "Nome do Diretório" saiu da tela; Dados Técnicos mostra a "Pasta do trabalho" da recepção com **Abrir** (Explorer) e Copiar.
- **Abrir no Explorer**: link `checkflow:abrir?caminho=...`. Cada computador instala uma vez `apps/web/public/ferramentas/instalar-abrir-pasta.cmd` (HKCU, sem administrador; só abre pastas, nunca executa arquivos). Link de download em Configurações › Geral e no "não abriu?" da ficha.
- Elementos da ficha: formato aberto próprio (`abertoLarguraMm`/`abertoAlturaMm`; vazio = herda o da ficha), ao lado do formato fechado.
- "Abrir" sem abridor instalado: se o navegador não perde o foco em 2 s, o CheckFlow mostra o passo a passo com o botão "Baixar o instalador" (lembra no navegador quando já funcionou). Instalador aceita `/todos` (todos os usuários, admin), `/silencioso` (GPO) e `/remover`.
- Correções do abridor (30/11): laço infinito no PowerShell 5.1 (`Split-Path -LiteralPath -Parent` não existe) → usa System.IO.Path; roda via `conhost --headless` (sem janela); procura a pasta "OP_DESCRICAO" do Prinergy (`Jobs\P26657` → `Jobs\P26657_CATALOGO INPOL`). A API também resolve a pasta real ao abrir a OP (`dominio/pasta-real.ts`, limite 3 s).
- Caminho que se perde no meio (alteração Jobs\P26657\UserDefinedFolders\... com a pasta real P26657_CATALOGO INPOL): abridor e API resolvem trecho a trecho; `{op}` da pasta de alterações usa o nome real da pasta da OP quando ela fica na pasta dos trabalhos. Reinstalar o abridor.

## 13. Acesso de outros PCs da rede — 01/12/2026

- Endereço: `http://ME-00274N:3010` (nome da máquina; o IP 192.168.1.193 é DHCP e pode mudar).
- Web: `lib/endereco-api.ts` troca `localhost` do `NEXT_PUBLIC_API_URL` pelo nome/IP pelo qual a página foi aberta (fetch, imagens e socket).
- API: CORS e socket.io aceitam `WEB_ORIGIN` (lista por vírgula) + a porta do web vinda da rede local (nome sem ponto, 10.x, 172.16–31.x, 192.168.x) — `common/origens-permitidas.ts`. Site de fora/IP público/outra porta: recusado.
- `next.config.ts`: `allowedDevOrigins` = nome e IPs desta máquina (o `next dev` bloqueia outro endereço).
- Firewall: regra do Windows já libera o Node.js (entrada, perfil Domínio). Se outro PC não abrir: `New-NetFirewallRule -DisplayName "CheckFlow 3010-3011" -Direction Inbound -Protocol TCP -LocalPort 3010,3011 -Action Allow -Profile Domain,Private` (PowerShell como admin).
- Esta máquina precisa ficar ligada com a API e o web rodando. Cada PC que for usar "Abrir pasta" instala o abridor (link na tela).

## 14. Repassar arrastando no quadro (Conferência por setor) — 02/12/2026

- Arrastar o cartão para a coluna de outro setor abre a confirmação (comentário opcional) e chama `POST /pendencias/:id/mover`.
- A pendência fica **ABERTA** ("Aguardando decisão") no setor escolhido, o setor recebe o aviso e a linha do tempo registra "Repassada para <setor>". A auditoria também registra o repasse.
- Só arrasta quem **executa** no setor em que a pendência está. Não dá para repassar com rodada aberta (EM_REVISAO). Tela desatualizada → 409.
- O cartão muda de coluna na hora; se a API recusar, volta.

## 15. Ler do arquivo (PitStop / Preflight+ do Prinergy) — 03/12/2026

- Botão **"Ler do arquivo (PitStop / Prinergy)"** em Dados Técnicos, no preenchimento. `GET /checklists/:id/arquivo-medido` só lê, não grava nada.
- Pasta: o endereço de rede da OP (ou pasta-base + nº da OP), resolvida até a pasta do trabalho (`Jobs\P26372_…`).
- Fontes:
  - **PitStop** (`UserDefinedFolders\PitStop\Sistema\checklist_P{n}.json`): componente, páginas, formato, coloridas × PB (`rotulo` 4x4/1x0/misto), cores especiais, verificações com problema e avisos do relatório. É a fonte principal.
  - **Preflight+** (`preflight+\*_OrigFileRep_en.xml`, callas): páginas, refile (TrimBox), sangria (BleedBox − TrimBox) e chapas por página. Fica de reserva: com PitStop, nenhum vem marcado; sem PitStop, só o mais recente de cada elemento vem marcado. Revisões (REV…) e partes (.pN) não são sugeridas.
- Chapas técnicas não contam como cor: HOT STAMP → hot stamping, FACA/corte → faca especial, verniz → verniz, relevo → aviso; marca de dobra é ignorada.
- A janela lista os arquivos; quem preenche escolhe o elemento de cada um (ou "não usar" / "só acabamento"). "Aplicar na ficha" preenche só o formulário:
  - formato fechado e total de páginas pelo miolo; formato aberto = dobro da largura do fechado, mesma altura;
  - sangria;
  - por elemento: páginas somadas, formato (folha bem mais larga que o miolo vai para o formato aberto) e cores;
  - acabamentos e Pantone.
- Cor especial que não existe no Banco Mestre é cadastrada. Tudo continua editável e há **Desfazer**. O Orçado × Ficha compara na hora.
- **Arquivo ainda não medido pelo PitStop** (status "em andamento" ou erro), 07/12/2026. Caso da P26767: 44 páginas em 33 PDFs, a pág. 41 em andamento e a soma dava 43.
  - O arquivo vira **pendência**, em vez de sumir da conta.
  - A pendência é casada com o relatório do Preflight+ que tem as mesmas páginas no nome (`pag_41` ↔ `p-41`, `pag_02_03` ↔ `p-02E03`, `pag_16a20` ↔ `p-16a20`). Uma **cópia** dessa medida entra no lugar do arquivo do PitStop, com o nome e o elemento dele e um aviso. O relatório original continua na reserva do Preflight+, que mostra tudo o que o Prinergy mediu (a 1ª versão tirava a página de lá, e o Prinergy parecia ter contado 43).
  - Sem par, a pendência aparece em vermelho no modal.
  - O modal mostra a **soma das páginas marcadas por elemento**.
- **Páginas soltas agrupadas** (07/12/2026): na janela, os arquivos com o mesmo elemento sugerido e o mesmo formato viram **uma linha**, com um seletor para todos. No jornal da P26767, os 33 PDFs viraram "33 arquivos · 44 pág.".
  - Os sugeridos juntam entre fontes, incluindo a página coberta pelo Preflight+.
  - Os sem sugestão ficam num grupo próprio por fonte (a reserva do Preflight+ não se mistura).
  - Abrindo o grupo, dá para mudar um arquivo só; o seletor do grupo mostra "(vários)".
  - Os avisos do grupo não se repetem, e o "não é múltiplo de 4" de cada página solta dá lugar ao do total do miolo.
  - O agrupamento sai da leitura, não da escolha, para as linhas não pularem.
- **Quais páginas são só preto** (07/12/2026): a observação do elemento diz "Arquivo: 43 páginas coloridas, 1 só preto (pág. 6)". O campo `paginasSoPreto` vem na numeração do trabalho.
  - **PitStop:** só conta por arquivo. Com página solta ou arquivo todo colorido/todo PB, sabe quais pelo nome (`pag_06` → 6).
  - **Arquivo misto:** completa com as chapas por página do Preflight+ do mesmo arquivo, só se a conta de PB bater com a do PitStop (o Preflight+ vê chapas, não tinta; na P26767 ele vê CMYK na pág. 6, que é só preto).
  - Sem como saber, a observação diz "mais N sem identificar".
  - A página coberta pelo Preflight+ passou a entrar na conta de coloridas × PB (antes dava 42 + 1 = 43).

## 15b. Pasta e envio de arquivos da revisão — 07/12/2026

- Em "Registrar alteração", abaixo de "Pasta dos arquivos da revisão": campo **Nome da nova pasta** (padrão REV{n}, ou "alteracao 07-12-26") + **Criar pasta**. O caminho no campo é atualizado com o caminho real.
- **Onde cria:** sempre dentro da pasta das revisões da OP (Configurações › Geral, até o trecho da REV; sem modelo, a pasta da OP).
  - A tela manda só o nome (sem `\ / : * ? " < > |`, sem `..`, sem nome reservado do Windows).
  - O "P26767" é resolvido para o nome real (P26767_JORNAL…), mesmo que `Originais_cliente` ainda não exista.
  - Se a pasta da OP não existe no servidor, recusa (não cria uma pasta de OP falsa em Jobs).
  - Modelo sem {op} também é recusado.
- **Envio:** depois de criar, aparece a área "arraste aqui / Escolher arquivos", com barra de progresso (XMLHttpRequest).
  - `POST /checklists/:id/alteracoes/arquivos?nome=REV1` em multipart; o busboy grava direto na rede, sem memória, até 4 GB por arquivo e 100 por envio.
  - Enquanto chega, o arquivo fica como `.enviando`; o que ficou pela metade é apagado.
  - Nome repetido vira "arquivo (2).pdf" (nunca sobrescreve); caminho que o navegador mande no nome é descartado.
  - Se o caminho do campo for trocado à mão, o envio fica bloqueado.
- **Apagar envio errado:** cada arquivo enviado tem uma caixa de seleção, com "selecionar todos", e o botão **Apagar selecionados (N)** pede confirmação ("Não tem como desfazer").
  - `POST /checklists/:id/alteracoes/arquivos/apagar {nome, arquivos[]}`.
  - O servidor só apaga arquivo comum, pelo nome exato, dentro da subpasta; nome com caminho, pasta ou atalho é recusado. O que já não estava lá volta em `naoEncontrados`.
  - A tela só oferece os arquivos enviados nela mesma (sem banco, o servidor não sabe quem mandou o quê). Arquivo de outro envio se apaga pelo Explorer.
- **Nada vai para o banco** (pedido do usuário): nem os arquivos nem a lista de nomes, e não há auditoria do envio. Só o caminho da pasta segue no registro da REV, como antes.

## 16. Box "Preflight do arquivo" — 03/12/2026

- Box na tela da OP e no preenchimento (abaixo do Orçado × Ficha). "Importar do PitStop / Prinergy" chama `POST /checklists/:id/preflight`, que lê a pasta do trabalho e guarda uma cópia na OP (`preflightArquivo`, `preflightLidoEm`, migração 20261203150000). `GET` devolve o que foi importado; todos os setores veem. Auditoria: PREFLIGHT_IMPORTADO.
- Fontes:
  - **PitStop:** a 1ª página do `_relatorio.pdf` de cada arquivo normalizado (`2 Normalizados`), lida com o pdf-parse. Já vem em português, em Erros / Avisos / Informações / Correções, com "(Nx nas páginas …)". Somam-se as verificações com problema do `checklist_P{n}.json`. Sem o PDF, usa o resumo do JSON.
  - **Preflight+:** `<results><hits rule_id severity>` de cada `*_OrigFileRep_en.xml`, com o nome da regra do perfil. As regras comuns são traduzidas (resolução, texto < 4,5 pt, cor de registro, RGB, Lab/ICC, tamanhos diferentes…) e as páginas compactadas (1-3,7).
- O box mostra primeiro os arquivos com erro, depois os com aviso. Informações e correções do PitStop ficam recolhidas, assim como os arquivos sem problema.
- No preenchimento, **"Copiar para Problemas no arquivo"** (opcional: incluir avisos) acrescenta o texto ao campo, que continua editável. Lembrete: problema no arquivo segue para o PCP ao concluir.

## 17. Aviso ao cliente no quadro — 07/12/2026

Controle do que foi informado ao cliente: a pré anota um problema (imagem em baixa…), e a recepção ou o comercial avisa o cliente fora do sistema (e-mail, telefone). Antes ninguém sabia se e quando o cliente foi avisado.

- **Barra à esquerda do card** em "Conferência por setor":
  - 🟠 laranja: há problema a avisar;
  - 🔴 vermelha: a avisar há mais que o prazo do alerta (Configurações › Geral, o mesmo das alterações, padrão 3 h);
  - 🟢 verde: cliente avisado;
  - sem barra: conferência interna ("conferir com o orçamento no ERP").
- **Quais cards pedem aviso:**
  - automático, quando a rodada conclui com problema (Problemas no arquivo ou item com problema);
  - manual, no repasse arrastando, com a caixa "Precisa avisar o cliente".
  - Cada problema novo recomeça a contagem e apaga o "avisado" anterior.
- **Card sem problema marcado** (conferência simples): quem executa no setor também vê **"Marcar cliente avisado"**, discreto, para registrar uma ligação ou um e-mail mesmo assim. Ao marcar, o card fica verde.
- **Botão "Cliente avisado"** (quem executa no setor do card): canal (telefone, e-mail, WhatsApp, pessoalmente, outro), observação e, se a OP está "Aguardando decisão", a opção de passar para **Aguardando arquivo do cliente**.
  - **desfazer** volta a barra e o status que o aviso mudou (se nada mudou depois).
- **Registro:** na pendência (`avisarClienteDesde`, `clienteAvisadoEm/Por/Canal/Obs`, enum `CanalAviso`, migração `20261207120000_aviso_cliente`) e na **tramitação** ("Cliente avisado por telefone — aguardando arquivo do cliente", com a observação), que aparece na linha do tempo da OP. Auditoria como PENDENCIA_ACAO.
- **Migração:** as pendências em aberto cujo motivo não é a conferência simples já entram como "avisar" (P26913 e P26924 no dia).
- **Rotas:** `POST /pendencias/:id/cliente-avisado {canal, observacao?, aguardarArquivo?, versao?}`, `POST /pendencias/:id/cliente-avisado/desfazer`; `POST /pendencias/:id/mover` aceita `avisarCliente`.
- **Arquivo novo chegou** (07/12/2026): ao soltar um card **"Aguardando arquivo"** na coluna do setor que preenche o checklist (Pré-impressão), abre a janela **"Registrar alteração do cliente"**, a mesma da tela de alterações, com a OP fixa.
  - Ao registrar, a REV entra no quadro de alterações e o card vai para a pré, com o comentário "Arquivo novo do cliente — REVn registrada".
  - "Só repassar, sem registrar alteração" volta ao repasse comum; Cancelar não muda nada.
  - O quadro recebe `checklist.enderecoRede` e `versao.modelo.setorPreenchimentoId`, e o `onDone` do RegistrarAlteracao passa a REV criada.
- **Correção (07/12/2026):** ao sair de "Aguardando arquivo" (repasse arrastando sem marcar aviso, ou ação do fluxo), o aviso daquele problema acaba: a barra some, em vez de continuar verde na pré com o "avisado" do 1º problema. O histórico fica na linha do tempo. A tela segue a mesma regra no arrastar.

## 18. Pendência separada: arquivo × estrutura (07/12)

- Conferência com problema de **arquivo** (ficha "Problemas no arquivo") **e** de **estrutura** (itens marcados como Problema: páginas, formato… × orçado) abre **duas pendências** (`Pendencia.parte` = `ARQUIVO` / `ESTRUTURA`; migração `20261207150000_parte_pendencia`). Arquivo nasce com "avisar o cliente"; estrutura não. Só um dos dois (ou nenhum) continua uma pendência só (`GERAL`), como antes.
- Cada parte anda sozinha no quadro (selo "Arquivo"/"Estrutura" no card). A OP só fica APROVADA quando não sobra parte aberta; cancelar a OP numa parte cancela a outra. Na parte ARQUIVO, "resolver"/"aceitar divergência" não mexem nos itens da conferência (são da estrutura).
- Pendência antiga com os dois motivos juntos: botão **Separar** no card (quem executa no setor) → escolhe o setor de cada parte entre o setor atual e os **destinos dos fluxos** dele (Configurações › Fluxo). `GET/POST /pendencias/:id/separar`. A original fica com a estrutura (e o histórico); o arquivo vira pendência nova levando o aviso ao cliente (e o "aguardando arquivo").
- Rodada nova numa OP separada: a parte que mudou volta para a conferência; a que não mudou e está ABERTA segue onde está (ex.: Comercial revendo orçamento); a que não aparece mais é encerrada como resolvida.
- Quadro: o botão de registrar aviso virou "Marcar como avisado" (contorno), para não ser confundido com o status "Cliente avisado".
- Ajuste (P26767): "Corrigir checklist" agora atualiza o motivo das pendências abertas (ex.: "Problemas no arquivo" incluído depois liga o "avisar o cliente"). O "Separar" aparece em toda pendência única com problema: a janela traz o motivo de cada parte sugerido pela conferência e editável — o que não foi registrado (ex.: páginas só no comentário) se descreve ali.
- Ajuste 2 (P26767 recriada): as **divergências do quadro "Orçado × Ficha"** (JDF do Metrics) vão junto na conclusão e na correção (`divergenciasOrcado`, guardadas na rodada — migração `20261207170000_divergencias_orcado`) e contam como **problema de estrutura** ("Diverge do orçado: Total de páginas: orçado 52 × ficha 44"). Com "Problemas no arquivo" junto, a conclusão já separa em duas. Não travam o "Liberar" (são conferência com o ERP). O botão **"Separar arquivo e estrutura"** também aparece no painel de decisão da página da OP.
- Ajuste 3: na **conclusão**, quando vai separar (arquivo + estrutura), o rodapé mostra "Vai separar em duas pendências: Arquivo → [setor] · Estrutura → [setor]" — opções = conferência do modelo + destinos dos fluxos dela (`GET /pendencias/destinos/:setorId`); `destinoArquivoId`/`destinoEstruturaId` no concluir (fora dos fluxos, fica na conferência). Uma OP já separada não mostra "Separar" (cada card já é uma parte).
- Ajuste 4: **setor padrão de cada parte no modelo** (Configurações › Checklists: "Arquivo" ex. Recepção, "Estrutura" ex. Comercial/PCP; `Modelo.setorArquivoId/setorEstruturaId`, migração `20261207180000_modelo_setores_partes`). Na conclusão, os seletores já vêm com o padrão e são **obrigatórios** (sem padrão, quem conclui escolhe); a API também aplica o padrão se a tela não mandar. Na página da OP, cada painel de parte tem a faixa "PENDÊNCIA DO ARQUIVO · resolve com o cliente" / "PENDÊNCIA DA ESTRUTURA · páginas, formato… × orçado".
- Ajuste 5 (retorno do cliente): cadastradas no Fluxo (07/12) — Recepção: **"Cliente aprovou como está"** (RESOLVER, exige comentário; na parte ARQUIVO encerra só ela e aprova a OP se não sobrar parte) e **"Cliente vai enviar arquivo novo"** (AGUARDAR_ARQUIVO, fica na Recepção); Pré-impressão: **"Arquivo novo chegou — refazer checklist"** (REABRIR_CHECKLIST a partir de ABERTA, depois de arrastar o card "aguardando arquivo" para a pré e registrar a REV).

## 19. Aprovação do cliente (08/12/2026)

- Substitui a ficha técnica impressa e assinada. Na página da OP, o quadro **"Aprovação do cliente"** fica no topo da coluna lateral. Ele mostra a situação: sem aprovação, aprovado, aprovado com ressalva, reprovado ou "REV nova, aguardando aprovação". Tem também o botão **"Registrar aprovação do cliente"** e o histórico, com os comprovantes.
- **Registrar:** escolhe o resultado (aprovado, com ressalva ou reprovado) e o meio (InSite, prova de cor, prova montada, protótipo, e-mail, WhatsApp, telefone, pessoalmente ou outro).
  - O meio vem sugerido pelos serviços da OP. A data e a hora podem ser de antes (não do futuro). A versão já vem na atual.
  - Quem aprovou: um contato do cliente ou o nome digitado.
  - A observação é obrigatória na ressalva ou na reprovação.
  - Os comprovantes (prints colados ou arrastados) são opcionais.
  - **Quem registra:** quem executa num setor marcado **"Registra aprovação do cliente"** em Configurações › Setores, além da gestão. Começa com Recepção e Pré-impressão (migração `20261208120000_setor_registra_aprovacao`). Para os outros setores, o botão nem aparece.
- **Aprovar** (com ou sem ressalva) encerra a pendência do **arquivo**, e a OP fica aprovada se não sobrar outra parte. Reprovado não mexe na pendência.
- **REV nova** depois de aprovado: a situação passa a "aguardando nova aprovação".
- **Desfazer:** só quem registrou ou a gestão, sempre com motivo. Fica riscado no histórico e nunca se apaga.
- Selo da situação na lista de OPs e no quadro de conferência.
- **API:** `GET/POST /checklists/:id/aprovacoes` e `POST /checklists/:id/aprovacoes/:aprovacaoId/desfazer`. Tabela `aprovacoes_cliente` (migração `20261208090000_aprovacao_cliente`); as imagens ganharam `aprovacaoId`.

## 20. Linha do tempo da OP (08/12/2026)

- **Onde:** menu **"Linha do tempo da OP"**, ou o botão "Linha do tempo" no topo da página da OP. Digita o nº da OP (P26767 ou p26767) e escolhe na lista; com um resultado exato, abre direto.
- **O que mostra:**
  - **Cabeçalho:** abertura, encerramento (ou "em andamento") e tempo total.
  - **Tempo em cada setor:** soma das etapas. Partes separadas correm em paralelo, então a soma pode passar do total.
  - **Etapas, com duração:**
    - fila e preenchimento de cada rodada;
    - "Pendência com o setor" e "Aguardando arquivo do cliente", por setor e por parte;
    - revisões aguardando arte-final e em execução.

    A etapa em andamento fica destacada e o tempo dela anda com o relógio.
  - **Tudo o que aconteceu, por dia:** data e hora, quem fez, setor (de → para), parte (ARQUIVO/ESTRUTURA) e comentário. Entram:
    - abertura, rodadas (fila, assumida, concluída);
    - cada passo das pendências;
    - REVs, aprovações e aprovações desfeitas;
    - correções;
    - avisos ao cliente, serviços, orçado do Metrics, preflight, imagens e exclusão.
- **Como os dados são montados:** nada novo é gravado; tudo sai do que já existe (rodadas, tramitações, alterações, aprovações, correções e auditoria). Função pura `montarLinhaTempo`, em `linha-tempo/dominio`.
- **OP excluída:** continua sendo achada pela auditoria (selo "Excluída") e mostra o que ficou registrado lá, sem as etapas.
  - A partir de agora, a abertura e a exclusão gravam o nº interno da OP na auditoria. Assim, as ações das pendências de uma OP excluída também aparecem.
- **API:** `GET /linha-tempo?op=P26767` (busca) e `GET /linha-tempo/:id`.

## 21. Quem avisa o cliente (08/12/2026)

- Configurações › Setores ganhou **"Avisa o cliente"** (`Sector.avisaCliente`, migração `20261208140000_setor_avisa_cliente`). Já vem marcado em Recepção e Pré-impressão.
- **No quadro de conferência:** o botão "Marcar como avisado" (e o "desfazer") só aparece nos cards que estão num setor marcado, para quem executa nele. Ex.: a parte ESTRUTURA no Comercial ou no PCP não mostra o botão.
- **Na API:** `POST /pendencias/:id/cliente-avisado` recusa a pendência que está num setor não marcado.

## 22. Recado entre setores (08/12/2026)

- **Para que serve:** um setor fala com o card que está em outro **sem mover a pendência**. Ex. (P26767): o Comercial está revendo o orçamento (estrutura) e pede à Recepção, que está com o arquivo, que siga com as provas e a aprovação do cliente.
- **Mandar:** na página da OP, no painel do card de destino, o botão **"Mandar recado para {setor}"**. Aparece para quem executa em outro setor; a gestão vê sempre. Os usuários do setor de destino recebem uma notificação (sino).
- **No quadro:** o card fica com contorno roxo e o selo "Recado do Comercial: …" até alguém de lá dar ciente.
- **Ciente:** dentro do card (painel da OP), quem executa no setor do card registra **"Ciente"**, com resposta opcional. Quem mandou é notificado. Os recados ficam no card com quem/quando e aparecem na **linha do tempo** da OP.
- **API e dados:** `POST /pendencias/:id/recados` `{texto}` e `POST /pendencias/:id/recados/:recadoId/ciente` `{resposta?}`. Tabela `recados_pendencia` (migração `20261208160000_recado_pendencia`). O quadro recebe só os recados sem ciente; o detalhe da OP recebe todos.

## 23. REV depois de aprovada volta para a conferência (08/12/2026)

- **O que acontece:** quando a pré **conclui** uma REV, o card do **arquivo** volta para o quadro "Conferência por setor" se a OP ainda não tem aprovação do cliente para essa versão.
  - O card vai para o setor do arquivo no modelo (ex.: Recepção) com "REVn concluída — enviar ao cliente para aprovação".
  - A barra "Avisar o cliente" volta, e a OP passa a "em conferência".
- **Como fecha:** registrar a aprovação da REV fecha o card e a OP volta a "aprovada". A tramitação mantém o histórico no mesmo card.
- **Card já ativo:** a REV é registrada nele e o aviso ao cliente volta a ser pedido. Num card único (GERAL), o motivo não é trocado, porque guarda também a estrutura.
- **Quando nada muda:** só registrar a REV não mexe no quadro (quem faz é a pré, no quadro de Alterações). A conclusão também não mexe em OP cancelada, em OP ainda em preenchimento ou em REV já aprovada.

## 24. Serviços realizados — "O que realizar" com caixinha (08/12/2026)

- **Na página da OP:** cada serviço do "O que realizar" (prova montada, InSite, prova Epson…) tem uma caixinha. Ao ticar, ficam gravados o dia, a hora e quem fez. A observação é opcional e só existe na API por enquanto. Embaixo aparece "1 de 3 realizado(s)" ou "Tudo realizado".
- **Quem marca:** quem executa num setor com **"Marca serviços realizados"** em Configurações › Setores (já vem em Recepção e Pré-impressão), além da gestão. **Quem desmarca** (engano): quem marcou ou a gestão; a desmarcação fica na auditoria.
- **Nas outras telas:** na fila e no preenchimento, os serviços feitos aparecem verdes com ✓; passando o mouse, mostra quem fez e quando.
- **Na linha do tempo da OP:** "Prova montada realizada" e "… desmarcado".
- **API e dados:**
  - `POST` e `DELETE /checklists/:id/servicos/:servicoId/realizado`.
  - Tabela `servicos_realizados`, uma marca por serviço da OP, que guarda o nome do serviço no momento. Coluna `sectors.marcaServicos`. Migração `20261208180000_servico_realizado`.

## 25. Transferir para outro setor (10/12/2026)

- Os botões de decisão do card vêm das ações do Fluxo, que dependem do setor e do status. Com isso, a Recepção (sem ação de encaminhar) e qualquer card "Aguardando arquivo" podiam ficar sem botão para mandar a outro setor.
- O painel da OP ganhou **"Transferir para outro setor"**: lista todos os setores, com comentário e "Precisa avisar o cliente". É o mesmo que arrastar no quadro (`POST /pendencias/:id/mover`): só quem executa no setor do card; não aparece com o checklist sendo refeito.

## 26. Excluir OP em uso e tempo real (10/12/2026)

- **Quem exclui:** Administrador e Gestor. Antes de excluir, o modal mostra quem está com a OP na tela (e quem está preenchendo), os trabalhos em andamento e os setores que serão avisados.
- **OP em uso por outra pessoa:** é preciso marcar "Excluir mesmo assim". A API também barra: `DELETE /checklists/:id` responde 409 sem `?confirmar=1`. Consulta: `GET /checklists/:id/em-uso`.
- **Para quem estava nela:** a tela vira "A OP X foi excluída por Y". Os setores com pendência ou fila recebem notificação, e a exclusão fica na auditoria.
- **Tempo real:** cards e OPs se atualizam sozinhos em todas as telas. Ao voltar de uma queda de rede, a tela recarrega os dados. Salvar e concluir o preenchimento também avisam as outras telas. Configurações (setores, fluxo) ainda não são transmitidas.

## 27. Permissões por setor: arquivos da revisão e aviso ao cliente (10/12/2026)

- **Arquivos da pasta da revisão** (criar a pasta, enviar, apagar): só quem executa num setor com "Mexe nos arquivos da revisão" em Configurações › Setores (já vem em Recepção e Pré-impressão), além da gestão. Para os demais, o bloco some da tela de registrar alteração.
- **Mandar e-mail/WhatsApp ao cliente** (`POST /checklists/:id/notify-client`): só quem executa num setor com "Avisa o cliente", além da gestão. Para os demais, o botão "Avisar cliente" some.
- **API e dados:** `AcessosService.exigirPermissao`; coluna `sectors.gerenciaArquivos` (migração `20261210120000_setor_gerencia_arquivos`).
