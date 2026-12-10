import { Body, Controller, Delete, Get, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Role, StatusChecklist } from '@prisma/client';
import { ChecklistsService } from './checklists.service';
import { OrcadoService } from './orcado.service';
import { ArquivoMedidoService } from './arquivo-medido.service';
import { ServicosRealizadosService } from './servicos-realizados.service';
import { ConcluirRodadaDto, CorrigirChecklistDto, CreateChecklistDto, NotifyClientDto, ServicoRealizadoDto, ServicosDto } from './dto/checklist.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpsertFichaDto } from './dto/ficha.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('checklists')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('checklists')
export class ChecklistsController {
  constructor(
    private readonly checklists: ChecklistsService,
    private readonly orcadoService: OrcadoService,
    private readonly arquivoMedidoService: ArquivoMedidoService,
    private readonly servicosRealizados: ServicosRealizadosService,
  ) {}

  @SkipThrottle()
  @Get()
  listar(
    @Query('status', new ParseEnumPipe(StatusChecklist, { optional: true })) status?: StatusChecklist,
    @Query('q') q?: string,
  ) {
    return this.checklists.listar({ status, q });
  }

  @SkipThrottle()
  @Get('fila')
  fila(@CurrentUser() user: AuthenticatedUser) {
    return this.checklists.fila(user);
  }

  @SkipThrottle()
  @Get(':id')
  async detalhe(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    const [checklist, podeMarcarServicos] = await Promise.all([this.checklists.detalhe(id, user), this.servicosRealizados.podeMarcar(user)]);
    return { ...checklist, podeMarcarServicos };
  }

  @SkipThrottle()
  @Get(':id/ficha')
  ficha(@Param('id', ParseUUIDPipe) id: string) {
    return this.checklists.ficha(id);
  }

  @Put(':id/ficha')
  salvarFicha(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpsertFichaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.salvarFicha(id, dto, user);
  }

  @Put(':id/servicos')
  alterarServicos(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ServicosDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.alterarServicos(id, dto.servicosIds, user);
  }

  /** Marca um serviço do "O que realizar" como feito (quando e quem). */
  @Post(':id/servicos/:servicoId/realizado')
  marcarServico(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('servicoId', ParseUUIDPipe) servicoId: string,
    @Body() dto: ServicoRealizadoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.servicosRealizados.marcar(id, servicoId, dto.observacao, user);
  }

  @Delete(':id/servicos/:servicoId/realizado')
  desmarcarServico(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('servicoId', ParseUUIDPipe) servicoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.servicosRealizados.desmarcar(id, servicoId, user);
  }

  /** Corrige o checklist já concluído (preenchido errado). */
  @Put(':id/correcao')
  corrigir(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CorrigirChecklistDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.corrigir(id, dto, user);
  }

  /** Quem está usando a OP — mostrado antes de excluir. */
  @SkipThrottle()
  @Roles(Role.ADMIN, Role.GESTOR)
  @Get(':id/em-uso')
  emUso(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.emUso(id, user);
  }

  /** Em uso por outra pessoa: 409, a não ser com `?confirmar=1` (ciente de que interrompe). */
  @Roles(Role.ADMIN, Role.GESTOR)
  @Delete(':id')
  excluir(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser, @Query('confirmar') confirmar?: string) {
    return this.checklists.excluir(id, user, confirmar === '1');
  }

  @SkipThrottle()
  @Get(':id/orcado')
  orcado(@Param('id', ParseUUIDPipe) id: string) {
    return this.orcadoService.obter(id);
  }

  /** Lê (de novo) o JDF da OP no Metrics e guarda a cópia. */
  /** Mede os arquivos do trabalho (PitStop / Preflight+ do Prinergy) para pré-preencher a ficha. Só lê. */
  @Get(':id/arquivo-medido')
  arquivoMedido(@Param('id', ParseUUIDPipe) id: string) {
    return this.arquivoMedidoService.ler(id);
  }

  /** Box "Preflight do arquivo": o que foi importado por último. */
  @Get(':id/preflight')
  preflight(@Param('id', ParseUUIDPipe) id: string) {
    return this.arquivoMedidoService.obterPreflight(id);
  }

  /** Importa os erros de preflight (PitStop + Preflight+ do Prinergy) da pasta do trabalho. */
  @Post(':id/preflight')
  importarPreflight(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.arquivoMedidoService.importarPreflight(id, user);
  }

  @Post(':id/orcado')
  buscarOrcado(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.orcadoService.buscar(id, user);
  }

  @Get(':id/avisos')
  avisos(@Param('id', ParseUUIDPipe) id: string) {
    return this.checklists.avisosEnviados(id);
  }

  @Post()
  criar(@Body() dto: CreateChecklistDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.criar(dto, user);
  }

  @Post(':id/assumir')
  assumir(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.assumir(id, user);
  }

  @Post(':id/liberar')
  liberar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.liberar(id, user);
  }

  @Post(':id/concluir')
  concluir(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConcluirRodadaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.concluir(id, dto, user);
  }

  @Post(':id/notify-client')
  notificar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NotifyClientDto, @CurrentUser() user: AuthenticatedUser) {
    return this.checklists.notificarCliente(id, dto, user);
  }
}
