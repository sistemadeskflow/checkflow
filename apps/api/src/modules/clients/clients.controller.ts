import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { CreateClientContactDto } from './dto/create-client-contact.dto';
import { UpdateClientContactDto } from './dto/update-client-contact.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('clients')
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Get()
  findAll(@Query('search') search?: string, @Query('activeOnly') activeOnly?: string) {
    return this.clientsService.findAll({ search, activeOnly: activeOnly === 'true' });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.clientsService.findOne(id);
  }

  // recepção cadastra cliente/contato na hora de abrir a OP — qualquer usuário logado
  @Post()
  create(@Body() dto: CreateClientDto) {
    return this.clientsService.create(dto);
  }

  // recepção cadastra cliente/contato na hora de abrir a OP — qualquer usuário logado
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateClientDto) {
    return this.clientsService.update(id, dto);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Patch(':id/deactivate')
  deactivate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.clientsService.deactivate(id, user);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Patch(':id/reactivate')
  reactivate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.clientsService.reactivate(id, user);
  }

  // recepção cadastra cliente/contato na hora de abrir a OP — qualquer usuário logado
  @Post(':id/contacts')
  addContact(@Param('id') id: string, @Body() dto: CreateClientContactDto) {
    return this.clientsService.addContact(id, dto);
  }

  // recepção cadastra cliente/contato na hora de abrir a OP — qualquer usuário logado
  @Patch(':id/contacts/:contactId')
  updateContact(@Param('id') id: string, @Param('contactId') contactId: string, @Body() dto: UpdateClientContactDto) {
    return this.clientsService.updateContact(id, contactId, dto);
  }

  @Roles(Role.ADMIN, Role.GESTOR)
  @Delete(':id/contacts/:contactId')
  removeContact(@Param('id') id: string, @Param('contactId') contactId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.clientsService.removeContact(id, contactId, user);
  }
}
