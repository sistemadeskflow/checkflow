import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CanalAviso } from '@prisma/client';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

/** "Cliente avisado": quem está com a OP avisou o cliente do problema, fora do sistema. */
export class ClienteAvisadoDto {
  @ApiProperty({ enum: CanalAviso })
  @IsEnum(CanalAviso)
  canal!: CanalAviso;

  @ApiPropertyOptional({ example: 'Falei com o João, manda arquivo novo amanhã' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao?: string;

  @ApiPropertyOptional({ description: 'Passa a OP para "Aguardando arquivo do cliente"' })
  @IsOptional()
  @IsBoolean()
  aguardarArquivo?: boolean;

  @ApiPropertyOptional({ description: '`atualizadaEm` da pendência como a tela viu — se mudou, alguém agiu antes (409)' })
  @IsOptional()
  @IsISO8601()
  versao?: string;
}
