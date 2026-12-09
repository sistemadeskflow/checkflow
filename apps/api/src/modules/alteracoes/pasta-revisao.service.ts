import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import busboy from 'busboy';
import { createWriteStream, promises as fs } from 'fs';
import * as path from 'path';
import { pipeline } from 'stream/promises';
import type { Request } from 'express';
import { PrismaService } from '../../core/prisma/prisma.service';
import { montarPastaTrabalho } from '../checklists/dominio/pasta-trabalho';
import { resolverPastaReal } from '../checklists/dominio/pasta-real';
import { limparNomeArquivo, nomeAlternativo, pastaDasRevisoes, temPastaDaOp, validarNomePasta } from './dominio/pasta-revisao';

/** PDF de livro inteiro passa fácil de 1 GB */
const TAMANHO_MAXIMO = 4 * 1024 * 1024 * 1024;
const MAX_ARQUIVOS = 100;

const codigo = (err: unknown) => (err as NodeJS.ErrnoException).code ?? 'erro';
const existe = async (p: string) => !!(await fs.stat(p).catch(() => null));

/**
 * Pasta da revisão no servidor, pela tela de "Registrar alteração": cria a pasta (REV1,
 * "alteracao 07-12-26"…) e grava nela os arquivos que o operador enviar.
 *
 * Só mexe no disco — nada vai para o banco. A pasta é sempre a das revisões da OP
 * (Configurações › Geral); a tela manda só o nome da subpasta, nunca um caminho.
 */
@Injectable()
export class PastaRevisaoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Cria a subpasta `nome` dentro da pasta das revisões da OP (se já existir, só devolve). */
  async criar(checklistId: string, nome: string) {
    const destino = await this.destino(checklistId, nome);
    const jaExistia = await existe(destino);
    if (!jaExistia) {
      try {
        await fs.mkdir(destino, { recursive: true });
      } catch (err) {
        throw new ServiceUnavailableException(`Não foi possível criar ${destino}: ${codigo(err)}`);
      }
    }
    return { pasta: destino, jaExistia };
  }

  /**
   * Grava os arquivos do formulário (multipart) na subpasta `nome`, criando-a se preciso.
   * Vai direto para a rede, sem segurar o arquivo na memória; enquanto chega, fica como
   * "arquivo.pdf.enviando" e só ganha o nome no fim — arquivo pela metade não fica com cara de pronto.
   * Nome repetido não sobrescreve: vira "arquivo (2).pdf".
   */
  async enviar(checklistId: string, nome: string, req: Request) {
    if (!req.headers['content-type']?.startsWith('multipart/form-data')) throw new BadRequestException('Envie os arquivos como multipart/form-data');
    const { pasta } = await this.criar(checklistId, nome);

    const gravados: { nome: string; bytes: number }[] = [];
    const parciais = new Set<string>();
    const gravacoes: Promise<void>[] = [];
    let problema: Error | null = null;

    // nome com acento ("alteração.pdf") chega em UTF-8 do navegador
    const bb = busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: MAX_ARQUIVOS, fileSize: TAMANHO_MAXIMO, fields: 10 } });
    bb.on('file', (_campo, arquivo, info) => {
      const nomeLimpo = limparNomeArquivo(info.filename ?? '');
      const parcial = path.win32.join(pasta, `${nomeLimpo}.${process.hrtime.bigint()}.enviando`);
      parciais.add(parcial);
      let bytes = 0;
      arquivo.on('data', (b: Buffer) => (bytes += b.length));
      arquivo.on('limit', () => (problema ??= new PayloadTooLargeException(`${nomeLimpo} passa de 4 GB`)));
      gravacoes.push(
        pipeline(arquivo, createWriteStream(parcial, { flags: 'wx' }))
          .then(async () => {
            if (problema) return;
            const final = await this.nomeLivre(pasta, nomeLimpo);
            await fs.rename(parcial, path.win32.join(pasta, final));
            parciais.delete(parcial);
            gravados.push({ nome: final, bytes });
          })
          .catch((err: unknown) => {
            problema ??= new ServiceUnavailableException(`Não foi possível gravar ${nomeLimpo} em ${pasta}: ${codigo(err)}`);
            arquivo.resume();
          }),
      );
    });
    bb.on('filesLimit', () => (problema ??= new BadRequestException(`No máximo ${MAX_ARQUIVOS} arquivos por envio`)));

    try {
      await pipeline(req, bb);
      await Promise.all(gravacoes);
    } catch (err) {
      problema ??= err instanceof Error ? err : new Error(String(err));
    }
    // envio interrompido ou com erro: some com o que ficou pela metade
    await Promise.all([...parciais].map((p) => fs.rm(p, { force: true }).catch(() => undefined)));
    if (problema) throw problema;
    if (!gravados.length) throw new BadRequestException('Nenhum arquivo recebido');
    return { pasta, arquivos: gravados };
  }

  /**
   * Apaga arquivos enviados por engano da subpasta `nome`. Só arquivo comum, pelo nome exato
   * (o mesmo que o envio devolveu) — nome com caminho, pasta ou atalho é recusado.
   */
  async apagar(checklistId: string, nome: string, arquivos: string[]) {
    const lista = [...new Set(arquivos)];
    if (!lista.length) throw new BadRequestException('Escolha os arquivos a apagar');
    const invalido = lista.find((a) => !a || limparNomeArquivo(a) !== a);
    if (invalido !== undefined) throw new BadRequestException(`Nome de arquivo inválido: ${invalido}`);
    const pasta = await this.destino(checklistId, nome);

    const apagados: string[] = [];
    const naoEncontrados: string[] = [];
    for (const arquivo of lista) {
      const alvo = path.win32.join(pasta, arquivo);
      const info = await fs.lstat(alvo).catch(() => null);
      if (!info) {
        naoEncontrados.push(arquivo);
        continue;
      }
      if (!info.isFile()) throw new BadRequestException(`${arquivo} não é um arquivo — nada foi apagado a partir dele`);
      try {
        await fs.unlink(alvo);
        apagados.push(arquivo);
      } catch (err) {
        throw new ServiceUnavailableException(
          `Não foi possível apagar ${arquivo}${codigo(err) === 'EBUSY' || codigo(err) === 'EPERM' ? ' (aberto em outro programa?)' : ''}: ${codigo(err)}` +
            (apagados.length ? ` — já apagados: ${apagados.join(', ')}` : ''),
        );
      }
    }
    return { pasta, apagados, naoEncontrados };
  }

  private async nomeLivre(pasta: string, nome: string) {
    for (let i = 1; i < 1000; i++) {
      const tentativa = nomeAlternativo(nome, i);
      if (!(await existe(path.win32.join(pasta, tentativa)))) return tentativa;
    }
    throw new ServiceUnavailableException(`Nomes demais iguais a ${nome} em ${pasta}`);
  }

  /** Caminho final da subpasta, conferido: dentro da pasta das revisões de uma OP que existe. */
  private async destino(checklistId: string, nome: string) {
    const valido = validarNomePasta(nome);
    if ('erro' in valido) throw new BadRequestException(valido.erro);

    const checklist = await this.prisma.checklist.findUnique({ where: { id: checklistId }, select: { referencia: true, enderecoRede: true } });
    if (!checklist) throw new NotFoundException('OP não encontrada');
    const settings = await this.prisma.appSettings.findUnique({ where: { id: 1 }, select: { pastaTrabalhos: true, pastaAlteracoes: true } });
    const op = checklist.referencia.trim().toUpperCase();
    const pastaDaOp = checklist.enderecoRede.trim() || montarPastaTrabalho(settings?.pastaTrabalhos, op);

    const pai = pastaDasRevisoes(settings?.pastaAlteracoes, op, pastaDaOp);
    if (!pai) throw new BadRequestException('A OP não tem pasta do trabalho — informe o endereço de rede da OP ou a pasta das alterações em Configurações › Geral');
    if (!temPastaDaOp(pai, op))
      throw new BadRequestException(`A pasta das alterações (${pai}) não separa por OP — em Configurações › Geral use {op} no caminho`);

    // "Jobs\P26767" → "Jobs\P26767_JORNAL OFFLINE ED 8"; e a pasta da OP tem que existir de
    // verdade: senão o mkdir criaria uma pasta de OP nova (vazia) ao lado da certa
    const { existente, real } = await this.resolverParcial(pai);
    if (!existente) throw new ServiceUnavailableException(`Sem acesso à pasta das alterações: ${pai}`);
    if (!temPastaDaOp(existente, op)) throw new NotFoundException(`Pasta do trabalho da OP ${op} não encontrada no servidor (${pai})`);
    return path.win32.join(real, valido.nome);
  }

  /**
   * O resolvedor de pasta real só resolve caminho que existe inteiro — e "…\Originais_cliente"
   * pode ainda não existir. Resolve o maior trecho que existe e mantém o resto como veio.
   */
  private async resolverParcial(caminho: string) {
    const { root } = path.win32.parse(caminho);
    const trechos = caminho.slice(root.length).split(/[\\/]+/).filter(Boolean);
    for (let n = trechos.length; n >= 0; n--) {
      const real = await resolverPastaReal(root + trechos.slice(0, n).join('\\'));
      if (await existe(real)) return { existente: real, real: path.win32.join(real, ...trechos.slice(n)) };
    }
    return { existente: null, real: caminho };
  }
}
