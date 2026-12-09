import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsISO8601, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Separar a pendência em duas: arquivo (resolve com o cliente) e estrutura (PCP/Comercial). */
export class SepararPendenciaDto {
  @ApiProperty({ description: 'Setor que fica com o problema de arquivo (ex.: Recepção, que fala com o cliente)' })
  @IsUUID()
  setorArquivoId!: string;

  @ApiProperty({ description: 'Setor que fica com o problema de estrutura (ex.: PCP ou Comercial)' })
  @IsUUID()
  setorEstruturaId!: string;

  @ApiPropertyOptional({ description: 'Problema de arquivo (padrão: "Problemas no arquivo" da ficha)' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  motivoArquivo?: string;

  @ApiPropertyOptional({ description: 'Problema de estrutura (padrão: itens com problema na conferência)' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  motivoEstrutura?: string;

  @ApiPropertyOptional({ description: 'A parte do arquivo fica com a barra "avisar o cliente" (padrão: sim)' })
  @IsOptional()
  @IsBoolean()
  avisarCliente?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string;

  @ApiPropertyOptional({ description: '`atualizadaEm` da pendência como a tela viu — se mudou, alguém agiu antes (409)' })
  @IsOptional()
  @IsISO8601()
  versao?: string;
}
