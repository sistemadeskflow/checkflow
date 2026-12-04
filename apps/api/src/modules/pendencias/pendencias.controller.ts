import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { PendenciasService } from './pendencias.service';
import { ExecutarAcaoDto } from './dto/executar-acao.dto';
import { MoverPendenciaDto } from './dto/mover-pendencia.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('pendencias')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('pendencias')
export class PendenciasController {
  constructor(private readonly pendencias: PendenciasService) {}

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
}
