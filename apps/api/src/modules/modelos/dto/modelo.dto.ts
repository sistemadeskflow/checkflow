import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, MinLength, ValidateNested } from 'class-validator';
import { TipoItem } from '@prisma/client';

/** Item no mesmo formato do checklist do Deskflow: rótulo, tipo e seção. */
export class ModeloItemDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  rotulo: string;

  @ApiProperty({ enum: TipoItem, description: 'BOOLEAN = Sim/Não · TEXT = Texto · STATUS = OK/Problema/N-A' })
  @IsEnum(TipoItem)
  tipo: TipoItem;

  @ApiPropertyOptional({ description: 'Seção (agrupa itens no preenchimento)' })
  @IsOptional()
  @IsString()
  secao?: string;

  @ApiPropertyOptional({ description: 'Ícone Remix Icon da seção, ex. ri-file-list-line' })
  @IsOptional()
  @IsString()
  icone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  ordem?: number;
}

export class CreateModeloDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  nome: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descricao?: string;

  @ApiProperty({ description: 'Setor cujos operadores preenchem o checklist (fila)' })
  @IsUUID()
  setorPreenchimentoId: string;

  @ApiProperty({ description: 'Setor que recebe a pendência quando algum item fica como Problema' })
  @IsUUID()
  setorPendenciaId: string;

  @ApiPropertyOptional({ nullable: true, description: 'Pendência separada: setor da parte do arquivo (ex.: Recepção). Vazio = quem conclui escolhe' })
  @IsOptional()
  @IsUUID()
  setorArquivoId?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Pendência separada: setor da parte da estrutura (ex.: Comercial ou PCP). Vazio = quem conclui escolhe' })
  @IsOptional()
  @IsUUID()
  setorEstruturaId?: string | null;

  @ApiProperty({ type: [ModeloItemDto], description: 'Itens de conferência (OK/Problema/N-A etc.) — pode ser vazio: o checklist fica só com a ficha técnica' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ModeloItemDto)
  itens: ModeloItemDto[];
}

export class UpdateModeloDto extends PartialType(CreateModeloDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}
