import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsISO8601, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Repassar a pendência para outro setor (arrastar o cartão no quadro). */
export class MoverPendenciaDto {
  @ApiProperty({ description: 'Setor que passa a ficar com a pendência' })
  @IsUUID()
  setorId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string;

  @ApiPropertyOptional({ description: "Marca que há problema a avisar ao cliente (barra laranja no quadro)" })
  @IsOptional()
  @IsBoolean()
  avisarCliente?: boolean;

  @ApiPropertyOptional({ description: '`atualizadaEm` da pendência como a tela viu — se mudou, alguém agiu antes (409)' })
  @IsOptional()
  @IsISO8601()
  versao?: string;
}
