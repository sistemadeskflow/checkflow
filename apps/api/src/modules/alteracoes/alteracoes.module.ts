import { Module } from '@nestjs/common';
import { AcessosModule } from '../acessos/acessos.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { PendenciasModule } from '../pendencias/pendencias.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AlteracoesController } from './alteracoes.controller';
import { AlteracoesService } from './alteracoes.service';
import { PastaRevisaoService } from './pasta-revisao.service';

@Module({
  imports: [AcessosModule, AuditLogModule, PendenciasModule, RealtimeModule],
  controllers: [AlteracoesController],
  providers: [AlteracoesService, PastaRevisaoService],
})
export class AlteracoesModule {}
