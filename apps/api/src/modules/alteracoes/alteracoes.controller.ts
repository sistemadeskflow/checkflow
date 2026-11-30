import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AlteracoesService } from './alteracoes.service';
import {
  CancelarAlteracaoDto,
  ConcluirAlteracaoDto,
  CreateAlteracaoDto,
  FiltroHistoricoDto,
  ProgressoAlteracaoDto,
} from './dto/alteracao.dto';

@ApiTags('alteracoes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AlteracoesController {
  constructor(private readonly alteracoes: AlteracoesService) {}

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
