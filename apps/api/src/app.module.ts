import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { PrismaModule } from './core/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { SectorsModule } from './modules/sectors/sectors.module';
import { AcessosModule } from './modules/acessos/acessos.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { ModelosModule } from './modules/modelos/modelos.module';
import { ChecklistsModule } from './modules/checklists/checklists.module';
import { PendenciasModule } from './modules/pendencias/pendencias.module';
import { FluxoModule } from './modules/fluxo/fluxo.module';
import { ClientsModule } from './modules/clients/clients.module';
import { MessageTemplatesModule } from './modules/message-templates/message-templates.module';
import { SettingsModule } from './modules/settings/settings.module';
import { MasterDataModule } from './modules/master-data/master-data.module';
import { AlteracoesModule } from './modules/alteracoes/alteracoes.module';
import { AprovacoesModule } from './modules/aprovacoes/aprovacoes.module';
import { LinhaTempoModule } from './modules/linha-tempo/linha-tempo.module';

@Module({
  controllers: [AppController],
  imports: [
    // Limite geral folgado (600/min por IP); login e troca de senha têm @Throttle próprio.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    SectorsModule,
    AcessosModule,
    AuditLogModule,
    NotificationsModule,
    RealtimeModule,
    ModelosModule,
    ChecklistsModule,
    PendenciasModule,
    FluxoModule,
    ClientsModule,
    MessageTemplatesModule,
    SettingsModule,
    MasterDataModule,
    AlteracoesModule,
    AprovacoesModule,
    LinhaTempoModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
