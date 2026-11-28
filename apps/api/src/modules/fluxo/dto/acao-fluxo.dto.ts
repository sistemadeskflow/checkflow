import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { EfeitoAcao, StatusPendencia } from '@prisma/client';

export class CampoAcaoDto {
  @ApiProperty({ example: 'orcamentoNumero' })
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]*$/, { message: 'chave do campo: só letras, números e _' })
  chave: string;

  @ApiProperty({ example: 'Nº do orçamento revisado' })
  @IsString()
  @MinLength(1)
  rotulo: string;

  @ApiProperty({ enum: ['texto', 'numero', 'selecao'] })
  @IsIn(['texto', 'numero', 'selecao'])
  tipo: 'texto' | 'numero' | 'selecao';

  @ApiProperty()
  @IsBoolean()
  obrigatorio: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Opções do tipo selecao' })
  @ValidateIf((o: CampoAcaoDto) => o.tipo === 'selecao')
  @IsArray()
  @ArrayMinSize(2, { message: 'campo de seleção precisa de pelo menos 2 opções' })
  @IsString({ each: true })
  opcoes?: string[];
}

export class CreateAcaoFluxoDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  nome: string;

  @ApiProperty({ description: 'Setor onde a ação aparece' })
  @IsUUID()
  setorOrigemId: string;

  @ApiProperty({ enum: StatusPendencia, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(StatusPendencia, { each: true })
  statusOrigem: StatusPendencia[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  setorDestinoId?: string | null;

  @ApiProperty({ enum: EfeitoAcao })
  @IsEnum(EfeitoAcao)
  efeito: EfeitoAcao;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  exigeComentario?: boolean;

  @ApiPropertyOptional({ type: [CampoAcaoDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CampoAcaoDto)
  campos?: CampoAcaoDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  ordem?: number;

  @ApiPropertyOptional({ description: 'Cor do botão: accent | warn | err | neutral' })
  @IsOptional()
  @IsIn(['accent', 'warn', 'err', 'neutral'])
  cor?: string;

  // a tela de "Nova ação" envia o "Ativa" também na criação — sem ele aqui, o
  // forbidNonWhitelisted recusava toda ação nova ("property ativo should not exist")
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class UpdateAcaoFluxoDto extends PartialType(CreateAcaoFluxoDto) {}
