import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MasterDataCategory } from '@prisma/client';
import { IsEnum, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class CreateMasterDataItemDto {
  @ApiProperty({ enum: MasterDataCategory })
  @IsEnum(MasterDataCategory)
  category: MasterDataCategory;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  name: string;

  @ApiPropertyOptional({ description: 'Cor da amostra (#RRGGBB) — só para category=COR' })
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Cor no formato #RRGGBB' })
  colorHex?: string;
}