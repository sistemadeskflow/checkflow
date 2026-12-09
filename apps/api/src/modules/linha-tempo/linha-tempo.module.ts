import { Module } from '@nestjs/common';
import { LinhaTempoController } from './linha-tempo.controller';
import { LinhaTempoService } from './linha-tempo.service';

@Module({
  controllers: [LinhaTempoController],
  providers: [LinhaTempoService],
})
export class LinhaTempoModule {}
