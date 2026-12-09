import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  Matches,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CanalAlteracao, StatusAlteracao } from '@prisma/client';

export class NovoItemAlteracaoDto {
  @ApiPropertyOptional({
    example: '12-14',
    description: 'Página(s) — livre: "5", "12-14", "capa"',
  })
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

  @ApiPropertyOptional({
    description: 'Quando o cliente enviou (padrão: agora)',
  })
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

  @ApiPropertyOptional({
    description:
      'O cliente reenviou tudo: revisões ainda não assumidas ficam como substituídas',
  })
  @IsOptional()
  @IsBoolean()
  substituiAnteriores?: boolean;

  @ApiPropertyOptional({
    type: [NovoItemAlteracaoDto],
    description:
      'Itens pedidos (opcional — quem recebe nem sempre sabe; basta a observação)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => NovoItemAlteracaoDto)
  itens?: NovoItemAlteracaoDto[];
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

/** Filtro do histórico de alterações (as que já saíram do quadro). */
export class FiltroHistoricoDto {
  @ApiPropertyOptional({
    description: 'OP, cliente, descrição ou o que foi feito',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Recebida a partir de (AAAA-MM-DD)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inicial inválida' })
  de?: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    description: 'Recebida até (AAAA-MM-DD)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data final inválida' })
  ate?: string;

  @ApiPropertyOptional({
    enum: [
      StatusAlteracao.CONCLUIDA,
      StatusAlteracao.CANCELADA,
      StatusAlteracao.SUBSTITUIDA,
    ],
  })
  @IsOptional()
  @IsIn([
    StatusAlteracao.CONCLUIDA,
    StatusAlteracao.CANCELADA,
    StatusAlteracao.SUBSTITUIDA,
  ])
  status?: StatusAlteracao;
}

export class CancelarAlteracaoDto {
  @ApiProperty()
  @IsString()
  @MinLength(3, { message: 'Informe o motivo' })
  @MaxLength(1000)
  motivo: string;
}

/** Subpasta da revisão no servidor ("REV1", "alteracao 07-12-26") — só o nome, nunca caminho. */
export class PastaRevisaoDto {
  @ApiProperty({ example: 'REV1' })
  @IsString()
  @MaxLength(80)
  nome!: string;
}

/** Arquivos enviados por engano, a apagar da pasta da revisão (só nomes, sem caminho). */
export class ApagarArquivosRevisaoDto extends PastaRevisaoDto {
  @ApiProperty({ type: [String], example: ['arte capa.pdf'] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  arquivos!: string[];
}
