import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { PendenciasService } from './pendencias.service';
import { ExecutarAcaoDto } from './dto/executar-acao.dto';
import { MoverPendenciaDto } from './dto/mover-pendencia.dto';
import { ClienteAvisadoDto } from './dto/cliente-avisado.dto';
import { SepararPendenciaDto } from './dto/separar-pendencia.dto';
import { CienteRecadoDto, EnviarRecadoDto } from './dto/recado.dto';
import { RecadosService } from './recados.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('pendencias')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('pendencias')
export class PendenciasController {
  constructor(
    private readonly pendencias: PendenciasService,
    private readonly recados: RecadosService,
  ) {}

  @SkipThrottle()
  @Get()
  listar(@Query('ativas') ativas?: string) {
    return this.pendencias.listar({ ativas: ativas !== 'false' });
  }

  @SkipThrottle()
  @Get('minhas')
  minhas(@CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.minhas(user);
  }

  @Get(':id/acoes')
  acoes(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.acoesDisponiveis(id, user);
  }

  @Post(':id/acoes/:acaoId')
  executar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('acaoId', ParseUUIDPipe) acaoId: string,
    @Body() dto: ExecutarAcaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.pendencias.executar(id, acaoId, dto, user);
  }

  /** Repassar para outro setor (arrastar o cartão no quadro). */
  @Post(':id/mover')
  mover(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoverPendenciaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.mover(id, dto, user);
  }

  /** Marca que o cliente foi avisado do problema (barra verde no quadro). */
  @Post(':id/cliente-avisado')
  clienteAvisado(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ClienteAvisadoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.clienteAvisado(id, dto, user);
  }

  @Post(':id/cliente-avisado/desfazer')
  desfazerAviso(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.desfazerAviso(id, user);
  }

  /** Setores que um setor alcança pelos fluxos (ele mesmo + destinos das ações) — escolha do destino de cada parte. */
  @Get('destinos/:setorId')
  destinosDoSetor(@Param('setorId', ParseUUIDPipe) setorId: string) {
    return this.pendencias.destinosDoSetor(setorId);
  }

  /** Setores para onde dá para mandar cada parte ao separar (o setor atual e os destinos dos fluxos dele). */
  @Get(':id/separar')
  destinosSeparar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.destinosSeparar(id, user);
  }

  /** Separa arquivo (cliente) e estrutura (PCP/Comercial) em duas pendências. */
  @Post(':id/separar')
  separar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SepararPendenciaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.pendencias.separar(id, dto, user);
  }

  /** Recado para o card que está em outro setor — não move a pendência. */
  @Post(':id/recados')
  enviarRecado(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EnviarRecadoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.recados.enviar(id, dto, user);
  }

  /** "Ciente" de quem está com o card (resposta opcional). */
  @Post(':id/recados/:recadoId/ciente')
  cienteRecado(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('recadoId', ParseUUIDPipe) recadoId: string,
    @Body() dto: CienteRecadoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.recados.ciente(id, recadoId, dto, user);
  }
}
