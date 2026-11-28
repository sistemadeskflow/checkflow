import { Module } from '@nestjs/common';
import { PendenciasController } from './pendencias.controller';
import { PendenciasService } from './pendencias.service';
import { AcessosModule } from '../acessos/acessos.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [AcessosModule, NotificationsModule, RealtimeModule, AuditLogModule],
  controllers: [PendenciasController],
  providers: [PendenciasService],
  exports: [PendenciasService],
})
export class PendenciasModule {}
