import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PastaRevisaoService } from './pasta-revisao.service';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AcessosService } from '../acessos/acessos.service';
import { AlteracoesService } from './alteracoes.service';
import {
  ApagarArquivosRevisaoDto,
  CancelarAlteracaoDto,
  ConcluirAlteracaoDto,
  CreateAlteracaoDto,
  FiltroHistoricoDto,
  PastaRevisaoDto,
  ProgressoAlteracaoDto,
} from './dto/alteracao.dto';

@ApiTags('alteracoes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AlteracoesController {
  constructor(
    private readonly alteracoes: AlteracoesService,
    private readonly pastaRevisao: PastaRevisaoService,
    private readonly acessos: AcessosService,
  ) {}

  @SkipThrottle()
  @Get('alteracoes/quadro')
  quadro() {
    return this.alteracoes.quadro();
  }

  @SkipThrottle()
  @Get('alteracoes/historico')
  historico(@Query() filtro: FiltroHistoricoDto) {
    return this.alteracoes.historico(filtro);
  }

  @SkipThrottle()
  @Get('checklists/:id/alteracoes')
  daOp(@Param('id', ParseUUIDPipe) id: string) {
    return this.alteracoes.daOp(id);
  }

  @SkipThrottle()
  @Get('alteracoes/:id')
  detalhe(@Param('id', ParseUUIDPipe) id: string) {
    return this.alteracoes.detalhe(id);
  }

  /** Cria a pasta da revisão (REV1, "alteracao 07-12-26") dentro da pasta das alterações da OP. */
  @Post('checklists/:id/alteracoes/pasta')
  async criarPasta(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PastaRevisaoDto, @CurrentUser() user: AuthenticatedUser) {
    await this.acessos.exigirPermissao(user, 'gerenciaArquivos');
    return this.pastaRevisao.criar(id, dto.nome);
  }

  /**
   * Envia arquivos (multipart, campo livre) para a pasta da revisão `?nome=REV1` — só para o
   * disco, nada no banco. Sem limite de corpo do Nest: o busboy grava em fluxo, até 4 GB/arquivo.
   */
  @Post('checklists/:id/alteracoes/arquivos')
  @ApiConsumes('multipart/form-data')
  async enviarArquivos(@Param('id', ParseUUIDPipe) id: string, @Query() dto: PastaRevisaoDto, @Req() req: Request, @CurrentUser() user: AuthenticatedUser) {
    await this.acessos.exigirPermissao(user, 'gerenciaArquivos');
    return this.pastaRevisao.enviar(id, dto.nome, req);
  }

  /** Apaga arquivos enviados por engano da pasta da revisão (só arquivos, pelo nome exato). */
  @Post('checklists/:id/alteracoes/arquivos/apagar')
  async apagarArquivos(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApagarArquivosRevisaoDto, @CurrentUser() user: AuthenticatedUser) {
    await this.acessos.exigirPermissao(user, 'gerenciaArquivos');
    return this.pastaRevisao.apagar(id, dto.nome, dto.arquivos);
  }

  @Post('alteracoes')
  registrar(
    @Body() dto: CreateAlteracaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.registrar(dto, user);
  }

  @Post('alteracoes/:id/assumir')
  assumir(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.assumir(id, user);
  }

  @Post('alteracoes/:id/liberar')
  liberar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.liberar(id, user);
  }

  @Put('alteracoes/:id/progresso')
  progresso(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProgressoAlteracaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.progresso(id, dto, user);
  }

  @Post('alteracoes/:id/concluir')
  concluir(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConcluirAlteracaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.concluir(id, dto, user);
  }

  @Post('alteracoes/:id/cancelar')
  cancelar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelarAlteracaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alteracoes.cancelar(id, dto, user);
  }
}
