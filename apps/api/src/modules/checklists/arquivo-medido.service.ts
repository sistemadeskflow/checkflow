import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../core/prisma/prisma.service';
import { montarPastaTrabalho } from './dominio/pasta-trabalho';
import { resolverPastaReal } from './dominio/pasta-real';
import { cobrirPendentes, completarPaginasPb, lerPitStop, lerPreflight, nomeDoRelatorio, type ArquivoMedido } from './dominio/arquivo-medido';
import { lerRelatorioPitStop, lerResultadosPreflight, ordenarOcorrencias, type OcorrenciaPreflight } from './dominio/preflight';
import { AuditLogService } from '../audit-log/audit-log.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

/** Um arquivo no box "Preflight do arquivo". */
export interface PreflightDoArquivo {
  fonte: 'PITSTOP' | 'PREFLIGHT';
  nome: string;
  medidoEm: string | null;
  ocorrencias: OcorrenciaPreflight[];
}
export interface PreflightImportado {
  pasta: string;
  arquivos: PreflightDoArquivo[];
  erros: string[];
}

const PASTA_NORMALIZADOS = ['UserDefinedFolders', 'PitStop', '2 Normalizados'];
/** PDFs de relatório lidos ao mesmo tempo (rede) */
const PARALELO = 4;

/** Texto da 1ª página de um PDF (o resumo do relatório do PitStop). */
async function textoPrimeiraPagina(arquivo: string): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PDFParse } = require('pdf-parse') as typeof import('pdf-parse');
  const parser = new PDFParse({ data: await fs.readFile(arquivo) });
  try {
    return (await parser.getText({ first: 1 })).text;
  } finally {
    await parser.destroy();
  }
}

async function emLotes<T, R>(itens: T[], fn: (t: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < itens.length; i += PARALELO) saida.push(...(await Promise.all(itens.slice(i, i + PARALELO).map(fn))));
  return saida;
}

const PASTA_PITSTOP = ['UserDefinedFolders', 'PitStop', 'Sistema'];
const PASTA_PREFLIGHT = 'preflight+';
/** limite de relatórios lidos por vez (pastas com arquivo página a página têm dezenas) */
const MAX_RELATORIOS = 150;

/**
 * "Ler do arquivo": mede os arquivos do trabalho a partir do que o PitStop e o Preflight+ do
 * Prinergy deixam na pasta da OP. Só lê — quem preenche escolhe o que aplicar na ficha e pode
 * editar tudo antes de salvar.
 */
@Injectable()
export class ArquivoMedidoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Pasta do trabalho da OP, conferindo que dá para acessar. */
  private async pastaAcessivel(checklistId: string) {
    const checklist = await this.prisma.checklist.findUnique({ where: { id: checklistId }, select: { referencia: true, enderecoRede: true } });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    const pasta = await this.pastaDoTrabalho(checklist.referencia, checklist.enderecoRede);
    try {
      await fs.access(pasta);
    } catch (err) {
      const codigo = (err as NodeJS.ErrnoException).code;
      if (codigo === 'ENOENT') throw new NotFoundException(`Pasta do trabalho não encontrada: ${pasta}`);
      throw new ServiceUnavailableException(`Sem acesso à pasta do trabalho (${pasta}): ${codigo ?? 'erro'}`);
    }
    return pasta;
  }

  async ler(checklistId: string) {
    const pasta = await this.pastaAcessivel(checklistId);

    const [pitstop, preflight] = await Promise.all([this.lerPitStop(pasta), this.lerPreflight(pasta)]);
    // PitStop é a fonte principal: havendo medição dele, o Preflight+ fica de reserva (sem sugestão)
    const temPitStop = pitstop.arquivos.some((a) => a.sugestao);
    // no Preflight+ cada relatório é um PDF inteiro: com vários para o mesmo elemento (GUARDAS e
    // GUARDA1/GUARDA2, revestimento refeito…), só o mais recente vem marcado
    const vistos = new Set<string>();
    const reserva = preflight.arquivos.map((a) => {
      if (temPitStop || !a.sugestao) return { ...a, sugestao: null };
      if (vistos.has(a.sugestao)) return { ...a, sugestao: null };
      vistos.add(a.sugestao);
      return a;
    });
    // arquivo que o PitStop ainda não mediu não pode sumir da soma: uma cópia da medida do
    // Preflight+ das mesmas páginas entra no lugar dele; a reserva segue com tudo que o Prinergy mediu
    const cobertura = cobrirPendentes(pitstop.pendentes, reserva);
    const arquivos: ArquivoMedido[] = [...completarPaginasPb(pitstop.arquivos, preflight.arquivos), ...cobertura.substitutos, ...reserva];
    return { pasta, arquivos, pendentes: cobertura.pendentes, erros: [...pitstop.erros, ...preflight.erros] };
  }

  // ─── Box "Preflight do arquivo" ──────────────────────────────────────────────

  async obterPreflight(checklistId: string) {
    const c = await this.prisma.checklist.findUnique({ where: { id: checklistId }, select: { preflightArquivo: true, preflightLidoEm: true } });
    if (!c) throw new NotFoundException('Checklist não encontrado');
    return { preflight: (c.preflightArquivo as PreflightImportado | null) ?? null, lidoEm: c.preflightLidoEm };
  }

  /** Lê os erros de preflight (PitStop + Preflight+) e guarda uma cópia na OP. */
  async importarPreflight(checklistId: string, user: AuthenticatedUser) {
    const pasta = await this.pastaAcessivel(checklistId);
    const [pitstop, preflight] = await Promise.all([this.preflightPitStop(pasta), this.preflightPrinergy(pasta)]);
    const importado: PreflightImportado = {
      pasta,
      arquivos: [...pitstop.arquivos, ...preflight.arquivos],
      erros: [...pitstop.erros, ...preflight.erros],
    };
    const salvo = await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { preflightArquivo: importado as object, preflightLidoEm: new Date() },
      select: { preflightLidoEm: true, referencia: true },
    });
    const conta = (g: string) => importado.arquivos.reduce((s, a) => s + a.ocorrencias.filter((o) => o.gravidade === g).length, 0);
    await this.auditLog.log({
      actor: user,
      action: 'PREFLIGHT_IMPORTADO',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: { code: salvo.referencia, arquivos: importado.arquivos.length, erros: conta('ERRO'), avisos: conta('AVISO') },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { preflight: importado, lidoEm: salvo.preflightLidoEm };
  }

  /** PitStop: o resumo do `_relatorio.pdf` de cada arquivo normalizado + as verificações com problema do JSON. */
  private async preflightPitStop(pasta: string) {
    const sistema = path.win32.join(pasta, ...PASTA_PITSTOP);
    const normalizados = path.win32.join(pasta, ...PASTA_NORMALIZADOS);
    const erros: string[] = [];
    const itens: { nome: string; medidoEm: string | null; verif: OcorrenciaPreflight[]; doJson: OcorrenciaPreflight[] }[] = [];
    for (const arquivo of await this.listar(sistema, /^checklist_P\w+\.json$/i)) {
      let doc: { itens?: Record<string, ItemPitStopJson> };
      try {
        doc = JSON.parse((await fs.readFile(path.win32.join(sistema, arquivo), 'utf8')).replace(/^\uFEFF/, ''));
      } catch {
        erros.push(`PitStop: não foi possível ler ${arquivo}`);
        continue;
      }
      for (const item of Object.values(doc.itens ?? {})) {
        const nome = item.nome_final || item.nome;
        if (!nome) continue;
        const verif = (item.medicao?.verif ?? []).filter(([, , problema]) => problema).map(([o, d]): OcorrenciaPreflight => ({ gravidade: 'AVISO', texto: `${o}: ${d}`, vezes: null, paginas: null }));
        // reserva se não houver o PDF: o JSON traz as correções (1º) e os avisos (2º) sem páginas
        const [correcoes, avisos] = item.relatorio ?? [];
        const doJson: OcorrenciaPreflight[] = [
          ...(avisos ?? '').split(/;\s*/).filter(Boolean).map((t): OcorrenciaPreflight => ({ gravidade: 'AVISO', texto: t, vezes: null, paginas: null })),
          ...(correcoes ? [{ gravidade: 'CORRECAO' as const, texto: correcoes, vezes: null, paginas: null }] : []),
        ];
        itens.push({ nome, medidoEm: item.ultimo_evento ?? null, verif, doJson });
      }
    }
    const arquivos = await emLotes(itens, async (item): Promise<PreflightDoArquivo> => {
      const relatorio = path.win32.join(normalizados, item.nome.replace(/\.pdf$/i, '') + '_relatorio.pdf');
      let ocorrencias: OcorrenciaPreflight[] | null = null;
      try {
        ocorrencias = lerRelatorioPitStop(await textoPrimeiraPagina(relatorio));
      } catch {
        ocorrencias = null; // sem o PDF (apagado/movido): fica o que o JSON traz
      }
      return { fonte: 'PITSTOP', nome: item.nome, medidoEm: item.medidoEm, ocorrencias: ordenarOcorrencias([...item.verif, ...(ocorrencias ?? item.doJson)]) };
    });
    return { arquivos, erros };
  }

  /** Preflight+ do Prinergy: os resultados de cada relatório (*_OrigFileRep_en.xml). */
  private async preflightPrinergy(pasta: string) {
    const dir = path.win32.join(pasta, PASTA_PREFLIGHT);
    const nomes = await this.listar(dir, /_OrigFileRep_[a-z]{2}\.xml$/i);
    const comData = await Promise.all(nomes.map(async (n) => ({ n, t: (await fs.stat(path.win32.join(dir, n)).catch(() => null))?.mtimeMs ?? 0 })));
    const escolhidos = comData.sort((a, b) => b.t - a.t).slice(0, MAX_RELATORIOS);
    const erros: string[] = [];
    const arquivos = await emLotes(escolhidos, async ({ n, t }): Promise<PreflightDoArquivo | null> => {
      try {
        const xml = await fs.readFile(path.win32.join(dir, n), 'utf8');
        return { fonte: 'PREFLIGHT', nome: nomeDoRelatorio(n), medidoEm: t ? new Date(t).toISOString() : null, ocorrencias: lerResultadosPreflight(xml) };
      } catch {
        erros.push(`Preflight+: não foi possível ler ${n}`);
        return null;
      }
    });
    return { arquivos: arquivos.filter((a): a is PreflightDoArquivo => !!a), erros };
  }

  /** Pasta raiz do trabalho no Prinergy (Jobs\P26372_DESCRICAO), a partir do endereço da OP. */
  private async pastaDoTrabalho(referencia: string, enderecoRede: string) {
    let endereco = enderecoRede.trim();
    if (!endereco) {
      const settings = await this.prisma.appSettings.findUnique({ where: { id: 1 }, select: { pastaTrabalhos: true } });
      endereco = montarPastaTrabalho(settings?.pastaTrabalhos, referencia.trim().toUpperCase());
    }
    if (!endereco) throw new BadRequestException('A OP não tem pasta do trabalho — informe o endereço de rede na recepção');
    const real = await resolverPastaReal(endereco);
    // o endereço pode apontar para dentro do trabalho (…\P26372_X\arte): sobe até a pasta da OP
    const op = referencia.trim().toLowerCase();
    for (let atual = real.replace(/[\\/]+$/, ''); ; ) {
      if (path.win32.basename(atual).toLowerCase().startsWith(op)) return atual;
      const pai = path.win32.dirname(atual);
      if (pai === atual) return real;
      atual = pai;
    }
  }

  private async listar(pasta: string, filtro: RegExp) {
    try {
      const entradas = await fs.readdir(pasta, { withFileTypes: true });
      return entradas.filter((e) => e.isFile() && filtro.test(e.name)).map((e) => e.name);
    } catch {
      return [];
    }
  }

  private async lerPitStop(pasta: string) {
    const sistema = path.win32.join(pasta, ...PASTA_PITSTOP);
    const nomes = await this.listar(sistema, /^checklist_P\w+\.json$/i);
    const jsons = await Promise.all(
      nomes.map(async (arquivo) => ({ arquivo, conteudo: await fs.readFile(path.win32.join(sistema, arquivo), 'utf8').catch(() => '') })),
    );
    return lerPitStop(jsons.filter((j) => j.conteudo));
  }

  private async lerPreflight(pasta: string) {
    const dir = path.win32.join(pasta, PASTA_PREFLIGHT);
    const nomes = await this.listar(dir, /_OrigFileRep_[a-z]{2}\.xml$/i);
    const erros: string[] = [];
    if (nomes.length > MAX_RELATORIOS) erros.push(`Preflight+: ${nomes.length} relatórios — lidos só os ${MAX_RELATORIOS} mais recentes`);
    const comData = await Promise.all(nomes.map(async (n) => ({ n, t: (await fs.stat(path.win32.join(dir, n)).catch(() => null))?.mtimeMs ?? 0 })));
    const escolhidos = comData.sort((a, b) => b.t - a.t).slice(0, MAX_RELATORIOS);
    const arquivos: ArquivoMedido[] = [];
    for (const { n } of escolhidos) {
      try {
        arquivos.push(lerPreflight(n, await fs.readFile(path.win32.join(dir, n), 'utf8')));
      } catch {
        erros.push(`Preflight+: não foi possível ler ${n}`);
      }
    }
    return { arquivos: arquivos.filter((a) => a.paginas > 0), erros };
  }
}

interface ItemPitStopJson {
  nome?: string;
  nome_final?: string;
  ultimo_evento?: string;
  medicao?: { verif?: [string, string, boolean][] };
  relatorio?: string[];
}
