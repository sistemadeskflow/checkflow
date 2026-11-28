import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ModelosService } from './modelos.service';
import { CreateModeloDto, UpdateModeloDto } from './dto/modelo.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('modelos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('modelos')
export class ModelosController {
  constructor(private readonly modelos: ModelosService) {}

  @Get()
  findAll(@Query('ativos') ativos?: string) {
    return this.modelos.findAll(ativos === 'true');
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.modelos.findOne(id);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Post()
  create(@Body() dto: CreateModeloDto, @CurrentUser() user: AuthenticatedUser) {
    return this.modelos.create(dto, user);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateModeloDto, @CurrentUser() user: AuthenticatedUser) {
    return this.modelos.update(id, dto, user);
  }

  @Roles(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser, @Query('comOps') comOps?: string) {
    return this.modelos.remove(id, user, comOps === 'true');
  }
}
