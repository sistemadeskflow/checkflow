import { Module } from '@nestjs/common';
import { AcessosController } from './acessos.controller';
import { AcessosService } from './acessos.service';
import { AuditLogModule } from '../audit-log/audit-log.module';

@Module({
  imports: [AuditLogModule],
  controllers: [AcessosController],
  providers: [AcessosService],
  exports: [AcessosService],
})
export class AcessosModule {}
