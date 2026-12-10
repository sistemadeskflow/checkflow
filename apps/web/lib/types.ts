import type { ResumoAprovacao } from './aprovacao';

export type Role = 'ADMIN' | 'GESTOR' | 'USUARIO';
export type NivelAcessoSetor = 'VISUALIZAR' | 'EXECUTAR';
export type TipoItem = 'BOOLEAN' | 'TEXT' | 'STATUS';
export type ChecklistStatusValue = '' | 'OK' | 'PROBLEMA' | 'NA';
export type MessageTemplateTrigger = 'PROBLEMA' | 'SITUACAO';
export type StatusChecklist = 'EM_PREENCHIMENTO' | 'COM_PENDENCIA' | 'APROVADO' | 'CANCELADO';
export type StatusPendencia = 'ABERTA' | 'EM_REVISAO' | 'AGUARDANDO_ARQUIVO' | 'RESOLVIDA' | 'CANCELADA';
export type EfeitoAcao =
  | 'ENCAMINHAR'
  | 'REABRIR_CHECKLIST'
  | 'AGUARDAR_ARQUIVO'
  | 'ALTERAR_ORCAMENTO'
  | 'ACEITAR_DIVERGENCIA'
  | 'RESOLVER'
  | 'CANCELAR';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  sectorId: string | null;
}

export interface Operator {
  id: string;
  name: string;
  role: Role;
  jobTitle: string | null;
  sector: { name: string } | null;
}

export interface SetorRef {
  id: string;
  name: string;
}

export interface Sector extends SetorRef {
  description: string | null;
  order: number;
  /** quem executa no setor pode registrar a aprovação do cliente */
  registraAprovacao: boolean;
  /** setor que fala com o cliente: mostra "Marcar como avisado" no quadro */
  avisaCliente: boolean;
  /** quem executa no setor marca os serviços da OP como realizados */
  marcaServicos: boolean;
  /** quem executa no setor cria a pasta da revisão na rede, envia e apaga arquivos */
  gerenciaArquivos: boolean;
  _count?: { users: number };
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  jobTitle: string | null;
  active: boolean;
  sectorId: string | null;
  sector: SetorRef | null;
}

export interface Notification {
  id: string;
  checklistId: string | null;
  type: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  entitySnapshot: Record<string, unknown> | null;
  createdAt: string;
}

export interface ModeloItem {
  id: string;
  secao: string | null;
  icone: string | null;
  rotulo: string;
  tipo: TipoItem;
  ordem: number;
}

export interface ClientContact {
  id: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
}

export interface Client {
  id: string;
  name: string;
  active: boolean;
  cnpjCpf: string | null;
  address: string | null;
  observacoes: string | null;
  contacts: ClientContact[];
}

export interface MessageTemplate {
  id: string;
  name: string;
  content: string;
  trigger: MessageTemplateTrigger | null;
}

export interface AppSettings {
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean;
  smtpUser?: string | null;
  smtpFrom?: string | null;
  smtpPassConfigurada?: boolean;
  /** pasta dos JDF do Metrics; vazio = padrão */
  jdfDir?: string | null;
  alertaAlteracaoHoras?: number;
  /** quadro de alterações: concluídas somem depois desses dias */
  diasConcluidasAlteracao?: number;
  /** pasta-base dos trabalhos: endereço da OP = base + nº da OP (ou `{op}` no meio) */
  pastaTrabalhos?: string | null;
  /** pasta das alterações do cliente (`{op}`, `{rev}`); vazio = pasta da OP + `\REVn` */
  pastaAlteracoes?: string | null;
}

export interface Modelo {
  id: string;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  setorPreenchimentoId: string;
  setorPendenciaId: string;
  setorArquivoId?: string | null;
  setorEstruturaId?: string | null;
  setorPreenchimento: SetorRef;
  setorPendencia: SetorRef;
  versaoAtual: { id: string; numero: number; itens: ModeloItem[] };
  totalOps: number;
}

/** Serviço do "O que realizar" marcado como feito (quando e quem). */
export interface ServicoFeito {
  servicoId: string;
  feitoEm: string;
  feitoPorNome: string;
}

export interface ServicoRealizado extends ServicoFeito {
  id: string;
  servicoNome: string;
  feitoPorId: string | null;
  observacao: string | null;
}

export interface ChecklistResumo extends ResumoAprovacao {
  servicosRealizados?: ServicoFeito[];
  id: string;
  numero: number;
  referencia: string;
  client: { id: string; name: string };
  enderecoRede: string;
  descricao: string | null;
  /** o que realizar (Banco Mestre SERVICO): prova Epson, prova montada, InSite… */
  servicosIds: string[];
  lastNotifiedAt: string | null;
  lastNotifiedChannel: string | null;
  orcamentoNumero: string | null;
  status: StatusChecklist;
  criadoEm: string;
  atualizadoEm: string;
  versao: { numero: number; modelo: { id: string; nome: string } };
  rodadas: { numero: number; concluidaEm: string | null; setor: SetorRef; responsavel: { id: string; name: string } | null }[];
  pendencias: { id: string; status: StatusPendencia; setorAtual: SetorRef }[];
}

export interface Resposta {
  id: string;
  itemId: string;
  valor: string;
  valorOrcado: string | null;
  problema: boolean;
  aceito: boolean;
  observacao: string | null;
}

export interface Rodada {
  id: string;
  numero: number;
  setorId: string;
  setor: SetorRef;
  motivo: string | null;
  iniciadaEm: string;
  concluidaEm: string | null;
  concluidaPor: { id: string; name: string } | null;
  responsavelId: string | null;
  responsavel: { id: string; name: string } | null;
  assumidaEm: string | null;
  fichaSnapshot: FichaTecnica | null;
  respostas: Resposta[];
}

export interface Tramitacao {
  id: string;
  acaoId: string | null;
  descricao: string;
  autorNome: string;
  setorDe: SetorRef | null;
  setorPara: SetorRef | null;
  statusDe: StatusPendencia | null;
  statusPara: StatusPendencia;
  comentario: string | null;
  dados: Record<string, string> | null;
  criadaEm: string;
}

/** Recado de outro setor para o card — não move a pendência; destaca o card até o "ciente". */
export interface RecadoResumo {
  id: string;
  texto: string;
  autorNome: string;
  criadoEm: string;
  setorDe: SetorRef | null;
}

export interface Recado extends RecadoResumo {
  setorPara: SetorRef;
  cienteEm: string | null;
  cienteNome: string | null;
  resposta: string | null;
}

export interface PendenciaDetalhe {
  id: string;
  status: StatusPendencia;
  motivo: string;
  parte: PartePendencia;
  abertaEm: string;
  atualizadaEm: string;
  encerradaEm: string | null;
  clienteAvisadoEm?: string | null;
  setorAtualId: string;
  setorAtual: SetorRef;
  tramitacoes: Tramitacao[];
  recados: Recado[];
}

export interface ChecklistDetalhe {
  id: string;
  numero: number;
  referencia: string;
  client: Client;
  enderecoRede: string;
  descricao: string | null;
  /** o que realizar (Banco Mestre SERVICO): prova Epson, prova montada, InSite… */
  servicosIds: string[];
  lastNotifiedAt: string | null;
  lastNotifiedChannel: string | null;
  orcamentoNumero: string | null;
  orcamentoValor: string | null;
  status: StatusChecklist;
  criadoEm: string;
  criadoPor: { id: string; name: string };
  versao: {
    numero: number;
    modelo: {
      id: string;
      nome: string;
      setorPreenchimento: SetorRef;
      setorPendencia: SetorRef;
      /** pendência separada: setor padrão de cada parte (null = quem conclui escolhe) */
      setorArquivo?: SetorRef | null;
      setorEstrutura?: SetorRef | null;
    };
    itens: ModeloItem[];
  };
  rodadas: Rodada[];
  pendencias: PendenciaDetalhe[];
  ficha: FichaTecnica | null;
  podePreencher: boolean;
  /** setor do usuário marca serviços realizados (Configurações › Setores), ou gestão */
  podeMarcarServicos?: boolean;
  servicosRealizados: ServicoRealizado[];
  /** pode corrigir a última rodada concluída (preenchida errado) */
  podeCorrigir: boolean;
  /** correções feitas depois de concluída — mais recente primeiro */
  correcoes: CorrecaoChecklist[];
}

/** Correção da ficha/conferência: guarda o valor de antes e o de depois de cada campo. */
export interface CorrecaoChecklist {
  id: string;
  rodadaNumero: number;
  autorNome: string;
  motivo: string;
  criadaEm: string;
  mudancas: { campo: string; de: string; para: string }[];
}

export type CanalAviso = 'EMAIL' | 'TELEFONE' | 'WHATSAPP' | 'PESSOALMENTE' | 'OUTRO';

export type PartePendencia = 'GERAL' | 'ARQUIVO' | 'ESTRUTURA';

export interface PendenciaResumo {
  id: string;
  status: StatusPendencia;
  motivo: string;
  abertaEm: string;
  atualizadaEm: string;
  setorAtual: SetorRef;
  /** GERAL = um motivo só; ARQUIVO (com o cliente) / ESTRUTURA (PCP/Comercial) = separada */
  parte: PartePendencia;
  /** arquivo e estrutura ainda juntos — dá para separar em duas */
  podeSeparar?: boolean;
  /** recados de outros setores ainda sem "ciente" */
  recados?: RecadoResumo[];
  /** aviso ao cliente: desde quando há problema a avisar (null = conferência interna) */
  avisarClienteDesde: string | null;
  clienteAvisadoEm: string | null;
  clienteAvisadoPor: string | null;
  clienteAvisadoCanal: CanalAviso | null;
  clienteAvisadoObs: string | null;
  checklistId: string;
  checklist: ResumoAprovacao & {
    id: string;
    numero: number;
    referencia: string;
    enderecoRede: string;
    client: { id: string; name: string };
    status: StatusChecklist;
    /** setorPreenchimentoId: quem faz o checklist (pré-impressão) — onde o arquivo novo vai */
    versao: { modelo: { id: string; nome: string; setorPreenchimentoId: string } };
  };
  tramitacoes: Tramitacao[];
}

export interface CampoAcao {
  chave: string;
  rotulo: string;
  tipo: 'texto' | 'numero' | 'selecao';
  obrigatorio: boolean;
  opcoes?: string[];
}

export type CorAcao = 'accent' | 'warn' | 'err' | 'neutral';

export interface AcaoFluxo {
  id: string;
  nome: string;
  setorOrigemId: string;
  setorOrigem?: SetorRef;
  statusOrigem: StatusPendencia[];
  setorDestinoId: string | null;
  setorDestino: SetorRef | null;
  efeito: EfeitoAcao;
  exigeComentario: boolean;
  campos: CampoAcao[];
  ordem: number;
  ativo: boolean;
  cor: CorAcao | null;
}

/** Rodada aberta na fila de preenchimento. */
export type ItemFila = Rodada & { checklistId: string; checklist: ChecklistResumo };

// ─── Ficha técnica (Check-List Pré-Impressão do Deskflow) ───────────────────────

export type MasterDataCategory = 'COR' | 'ENCADERNACAO' | 'VERNIZ' | 'RELEVO' | 'FACA_ESPECIAL' | 'SERVICO';
export type SimNao = 'SIM' | 'NAO';
export type RelevoTipo = 'NENHUM' | 'BAIXO' | 'ALTO';
export type TipoElemento = 'CADERNO' | 'FOLHA';

export interface MasterDataItem {
  id: string;
  category: MasterDataCategory;
  name: string;
  colorHex: string | null;
  usageCount: number;
}

export interface ElementoFicha {
  id: string;
  nome: string;
  tipo: TipoElemento;
  order: number;
  larguraMm: number | null;
  alturaMm: number | null;
  /** formato aberto do elemento; null = o da ficha */
  abertoLarguraMm: number | null;
  abertoAlturaMm: number | null;
  sangriaMm: number | null;
  paginas: number | null;
  coresFrenteIds: string[];
  coresVersoIds: string[];
  observacao: string | null;
}

export interface FichaTecnica {
  id: string;
  nomeDiretorio?: string | null;
  formatoAbertoLarg?: number | null;
  formatoAbertoAlt?: number | null;
  formatoFechadoLarg?: number | null;
  formatoFechadoAlt?: number | null;
  tipoEncadernacaoId?: string | null;
  paginasTotal?: number | null;
  tiragem?: number | null;
  sangriaMm?: number | null;
  capaComOrelha?: SimNao | null;
  orelhaEsquerda?: string | null;
  orelhaDireita?: string | null;
  pantone?: boolean;
  verniz?: boolean;
  tipoVernizId?: string | null;
  vernizLocal?: string | null;
  hotStamping?: boolean;
  hotStampingLocal?: string | null;
  brilho?: boolean;
  textura?: string | null;
  relevo?: RelevoTipo;
  tipoRelevoId?: string | null;
  relevoLocal?: string | null;
  facaEspecial?: SimNao | null;
  tipoFacaEspecialId?: string | null;
  qtdPecas?: string | null;
  tamanhoAcabamento?: string | null;
  modoInsite?: boolean;
  modoProvaCor?: boolean;
  modoProvaMontada?: boolean;
  modoPrototipo?: boolean;
  modoPPS?: boolean;
  provasTubarao?: boolean;
  ajusteArquivo?: string | null;
  problemasArquivo?: string | null;
  assinaturaCheckList?: string | null;
  assinaturaFinalizado?: string | null;
  assinaturaConferencia?: string | null;
  elements: ElementoFicha[];
}
// ─── Prints colados na OP ────────────────────────────────────────────────────────
export interface ImagemChecklist {
  id: string;
  elemento: string | null;
  legenda: string;
  mime: string;
  tamanho: number;
  criadaEm: string;
  enviadaPor: { id: string; name: string };
  alteracao: { id: string; numero: number } | null;
}

// ─── Alterações do cliente (REV1, REV2…) ────────────────────────────────────────
export type StatusAlteracao = 'RECEBIDA' | 'EM_EXECUCAO' | 'CONCLUIDA' | 'CANCELADA' | 'SUBSTITUIDA';
export type CanalAlteracao = 'EMAIL' | 'WHATSAPP' | 'LINK' | 'PESSOALMENTE' | 'OUTRO';

export interface ItemAlteracao {
  id: string;
  ordem: number;
  paginas: string;
  descricao: string;
  feito: boolean;
  nota: string | null;
}

export interface Alteracao {
  id: string;
  checklistId: string;
  numero: number;
  recebidaEm: string;
  canal: CanalAlteracao;
  enderecoRede: string;
  observacao: string | null;
  status: StatusAlteracao;
  registradaPor: { id: string; name: string };
  responsavel: { id: string; name: string } | null;
  assumidaEm: string | null;
  concluidaPor: { id: string; name: string } | null;
  concluidaEm: string | null;
  resultado: string | null;
  motivoEncerramento: string | null;
  itens: ItemAlteracao[];
  checklist: {
    id: string;
    referencia: string;
    enderecoRede: string;
    status: StatusChecklist;
    client: { id: string; name: string };
    versao: { modelo: { setorPreenchimento: { id: string; name: string } } };
  };
  _count: { imagens: number };
}

export interface QuadroAlteracoes {
  alertaHoras: number;
  /** concluídas ficam no quadro por esses dias (Configurações › Geral) */
  diasConcluidas: number;
  alteracoes: Alteracao[];
}
