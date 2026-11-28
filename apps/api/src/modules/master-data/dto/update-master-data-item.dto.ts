import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

/** Só a cor é editável — renomear afetaria toda ficha que já usa o item (apagar e recriar). */
export class UpdateMasterDataItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Cor no formato #RRGGBB' })
  colorHex?: string;
}