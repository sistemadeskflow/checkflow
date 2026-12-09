import { Module } from '@nestjs/common';
import { ChecklistsController } from './checklists.controller';
import { ChecklistsService } from './checklists.service';
import { ImagensController } from './imagens.controller';
import { ImagensService } from './imagens.service';
import { OrcadoService } from './orcado.service';
import { ArquivoMedidoService } from './arquivo-medido.service';
import { ServicosRealizadosService } from './servicos-realizados.service';
import { AcessosModule } from '../acessos/acessos.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { MailModule } from '../mail/mail.module';
import { PendenciasModule } from '../pendencias/pendencias.module';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [AcessosModule, AuditLogModule, MailModule, PendenciasModule, RealtimeModule],
  controllers: [ChecklistsController, ImagensController],
  providers: [ChecklistsService, ImagensService, OrcadoService, ArquivoMedidoService, ServicosRealizadosService],
})
export class ChecklistsModule {}
