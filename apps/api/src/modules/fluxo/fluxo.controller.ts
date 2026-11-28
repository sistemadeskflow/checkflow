import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { FluxoService } from './fluxo.service';
import { CreateAcaoFluxoDto, UpdateAcaoFluxoDto } from './dto/acao-fluxo.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('fluxo')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('fluxo/acoes')
export class FluxoController {
  constructor(private readonly fluxo: FluxoService) {}

  @Get()
  listar() {
    return this.fluxo.listar();
  }

  @Roles(Role.ADMIN)
  @Post()
  criar(@Body() dto: CreateAcaoFluxoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.fluxo.criar(dto, user);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAcaoFluxoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.fluxo.atualizar(id, dto, user);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  remover(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.fluxo.remover(id, user);
  }
}
