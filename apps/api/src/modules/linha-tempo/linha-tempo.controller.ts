import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { LinhaTempoService } from './linha-tempo.service';

@ApiTags('Linha do tempo da OP')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@SkipThrottle()
@Controller('linha-tempo')
export class LinhaTempoController {
  constructor(private readonly linhaTempo: LinhaTempoService) {}

  /** Procura OPs pelo número (também as excluídas, pela auditoria). */
  @Get()
  buscar(@Query('op') op = '') {
    return this.linhaTempo.buscar(op);
  }

  /** Tudo o que aconteceu na OP, com data/hora e quem fez, e quanto tempo ficou em cada etapa. */
  @Get(':id')
  montar(@Param('id', ParseUUIDPipe) id: string) {
    return this.linhaTempo.montar(id);
  }
}
