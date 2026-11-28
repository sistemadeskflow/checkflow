import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CanalAlteracao } from '@prisma/client';

export class NovoItemAlteracaoDto {
  @ApiPropertyOptional({ example: '12-14', description: 'Página(s) — livre: "5", "12-14", "capa"' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  paginas?: string;

  @ApiProperty({ example: 'Trocar a foto do topo' })
  @IsString()
  @MinLength(2, { message: 'Descreva o que o cliente pediu' })
  @MaxLength(2000)
  descricao: string;
}

/** Recepção / pré-impressão registra o recebimento de uma alteração (vira a próxima REV da OP). */
export class CreateAlteracaoDto {
  @ApiProperty()
  @IsUUID()
  checklistId: string;

  @ApiPropertyOptional({ description: 'Quando o cliente enviou (padrão: agora)' })
  @IsOptional()
  @IsDateString()
  recebidaEm?: string;

  @ApiPropertyOptional({ enum: CanalAlteracao })
  @IsOptional()
  @IsEnum(CanalAlteracao)
  canal?: CanalAlteracao;

  @ApiPropertyOptional({ description: 'Pasta dos arquivos desta revisão' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  enderecoRede?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao?: string;

  @ApiPropertyOptional({ description: 'O cliente reenviou tudo: revisões ainda não assumidas ficam como substituídas' })
  @IsOptional()
  @IsBoolean()
  substituiAnteriores?: boolean;

  @ApiProperty({ type: [NovoItemAlteracaoDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe pelo menos um item da alteração' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => NovoItemAlteracaoDto)
  itens: NovoItemAlteracaoDto[];
}

export class ExecucaoItemDto {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty()
  @IsBoolean()
  feito: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  nota?: string;
}

/** Progresso do arte-final (marca itens e anota sem concluir). */
export class ProgressoAlteracaoDto {
  @ApiProperty({ type: [ExecucaoItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExecucaoItemDto)
  itens: ExecucaoItemDto[];
}

export class ConcluirAlteracaoDto extends ProgressoAlteracaoDto {
  @ApiProperty({ description: 'O que foi realizado' })
  @IsString()
  @MinLength(3, { message: 'Descreva o que foi realizado' })
  @MaxLength(4000)
  resultado: string;
}

export class CancelarAlteracaoDto {
  @ApiProperty()
  @IsString()
  @MinLength(3, { message: 'Informe o motivo' })
  @MaxLength(1000)
  motivo: string;
}
