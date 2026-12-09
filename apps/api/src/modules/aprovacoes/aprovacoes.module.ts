import { Module } from '@nestjs/common';
import { AcessosModule } from '../acessos/acessos.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { PendenciasModule } from '../pendencias/pendencias.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AprovacoesController } from './aprovacoes.controller';
import { AprovacoesService } from './aprovacoes.service';

@Module({
  imports: [AcessosModule, AuditLogModule, PendenciasModule, RealtimeModule],
  controllers: [AprovacoesController],
  providers: [AprovacoesService],
  exports: [AprovacoesService],
})
export class AprovacoesModule {}
