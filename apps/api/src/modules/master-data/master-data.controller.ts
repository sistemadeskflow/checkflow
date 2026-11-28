import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MasterDataCategory, Role } from '@prisma/client';
import { MasterDataService } from './master-data.service';
import { CreateMasterDataItemDto } from './dto/create-master-data-item.dto';
import { UpdateMasterDataItemDto } from './dto/update-master-data-item.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('master-data')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('master-data')
export class MasterDataController {
  constructor(private readonly masterDataService: MasterDataService) {}

  @Get()
  findAll(@Query('category') category?: MasterDataCategory, @Query('search') search?: string) {
    return this.masterDataService.findAll(category, search);
  }

  // Criar é aberto a todos: os seletores da ficha técnica criam item na hora. Editar e apagar
  // mexem no cadastro de todo mundo — só Admin/Gestor.
  @Post()
  findOrCreate(@Body() dto: CreateMasterDataItemDto) {
    return this.masterDataService.findOrCreate(dto);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMasterDataItemDto) {
    return this.masterDataService.update(id, dto);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.masterDataService.remove(id, user);
  }
}
