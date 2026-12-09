import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AprovacoesService } from './aprovacoes.service';
import {
  DesfazerAprovacaoDto,
  RegistrarAprovacaoDto,
} from './dto/aprovacao.dto';

@ApiTags('Aprovação do cliente')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('checklists/:id/aprovacoes')
export class AprovacoesController {
  constructor(private readonly aprovacoes: AprovacoesService) {}

  /** Histórico de aprovações da OP, a versão atual e a situação (aprovado, aguardando nova aprovação…). */
  @Get()
  listar(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aprovacoes.listar(id, user);
  }

  /** Registra a aprovação (ou reprovação) do cliente; aprovar encerra a pendência do arquivo. */
  @Post()
  registrar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarAprovacaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aprovacoes.registrar(id, dto, user);
  }

  @Post(':aprovacaoId/desfazer')
  desfazer(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('aprovacaoId', ParseUUIDPipe) aprovacaoId: string,
    @Body() dto: DesfazerAprovacaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aprovacoes.desfazer(id, aprovacaoId, dto, user);
  }
}
