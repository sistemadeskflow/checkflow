import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { NovaImagemDto } from './dto/imagem.dto';
import { ImagensService } from './imagens.service';

@ApiTags('checklists')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('checklists/:id/imagens')
export class ImagensController {
  constructor(private readonly imagens: ImagensService) {}

  @SkipThrottle()
  @Get()
  listar(@Param('id', ParseUUIDPipe) id: string, @Query('alteracaoId', new ParseUUIDPipe({ optional: true })) alteracaoId?: string) {
    return this.imagens.listar(id, alteracaoId);
  }

  /** O arquivo em si — usado direto no `<img src>` (o cookie de login vai junto). */
  @SkipThrottle()
  @Get(':imagemId')
  async arquivo(@Param('id', ParseUUIDPipe) id: string, @Param('imagemId', ParseUUIDPipe) imagemId: string, @Res() res: Response) {
    const imagem = await this.imagens.arquivo(id, imagemId);
    res.setHeader('Content-Type', imagem.mime);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(imagem.dados));
  }

  @Post()
  adicionar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NovaImagemDto, @CurrentUser() user: AuthenticatedUser) {
    return this.imagens.adicionar(id, dto, user);
  }

  @Delete(':imagemId')
  remover(@Param('id', ParseUUIDPipe) id: string, @Param('imagemId', ParseUUIDPipe) imagemId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.imagens.remover(id, imagemId, user);
  }
}
