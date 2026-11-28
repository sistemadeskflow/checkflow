import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AcessosService } from './acessos.service';
import { DefinirAcessosDto } from './dto/definir-acessos.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('acessos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('acessos')
export class AcessosController {
  constructor(private readonly acessosService: AcessosService) {}

  /** Setores que o usuário logado vê no Kanban, com o nível de cada um. */
  @Get('meus-setores')
  meusSetores(@CurrentUser() user: AuthenticatedUser) {
    return this.acessosService.setoresDoUsuario(user);
  }

  @Roles(Role.ADMIN)
  @Get('usuarios/:userId')
  doUsuario(@Param('userId') userId: string) {
    return this.acessosService.doUsuario(userId);
  }

  @Roles(Role.ADMIN)
  @Put('usuarios/:userId')
  definir(@Param('userId') userId: string, @Body() dto: DefinirAcessosDto, @CurrentUser() user: AuthenticatedUser) {
    return this.acessosService.definir(userId, dto, user);
  }
}
