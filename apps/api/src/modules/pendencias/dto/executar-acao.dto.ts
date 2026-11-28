import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ExecutarAcaoDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string;

  @ApiPropertyOptional({ description: 'Valores dos campos extras da ação, por chave', example: { orcamentoNumero: '1234-B' } })
  @IsOptional()
  @IsObject()
  dados?: Record<string, string>;

  @ApiPropertyOptional({ description: '`atualizadaEm` da pendência como a tela viu — se mudou, alguém agiu antes (409)' })
  @IsOptional()
  @IsISO8601()
  versao?: string;
}
