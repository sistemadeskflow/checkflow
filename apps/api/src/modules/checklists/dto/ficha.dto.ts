import { ApiPropertyOptional } from '@nestjs/swagger';
import { RelevoTipo, SimNao, TipoElemento } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/// Elemento dinâmico da ficha (Capa, Miolo, Marcador, Postal...) — substitui os campos fixos.
/// Sem `id`: o save sempre substitui a lista inteira (replace-all em transação, mesmo padrão
/// do `PrintPlanService.upsert`), evitando o problema de reenviar o `id` que o GET devolveu.
export class UpsertElementoFichaDto {
  @ApiPropertyOptional() @IsString() nome!: string;
  @ApiPropertyOptional({ enum: TipoElemento }) @IsOptional() @IsEnum(TipoElemento) tipo?: TipoElemento;

  @ApiPropertyOptional() @IsOptional() @IsNumber() larguraMm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() alturaMm?: number;
  @ApiPropertyOptional({ description: 'Formato aberto do elemento (vazio = o da ficha)' }) @IsOptional() @IsNumber() abertoLarguraMm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() abertoAlturaMm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sangriaMm?: number;

  @ApiPropertyOptional() @IsOptional() @IsInt() paginas?: number;

  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) coresFrenteIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) coresVersoIds?: string[];

  @ApiPropertyOptional() @IsOptional() @IsString() observacao?: string;
}

export class UpsertFichaDto {
  @ApiPropertyOptional({ type: [UpsertElementoFichaDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpsertElementoFichaDto)
  elements?: UpsertElementoFichaDto[];

  @ApiPropertyOptional() @IsOptional() @IsString() nomeDiretorio?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() formatoAbertoLarg?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() formatoAbertoAlt?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() formatoFechadoLarg?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() formatoFechadoAlt?: number;

  @ApiPropertyOptional() @IsOptional() @IsString() tipoEncadernacaoId?: string;

  @ApiPropertyOptional() @IsOptional() @IsInt() paginasTotal?: number;

  @ApiPropertyOptional({ description: 'Tiragem numérica (nº de exemplares)' })
  @IsOptional() @IsInt() tiragem?: number;
  @ApiPropertyOptional({ description: 'Sangria em mm, aplicada nas 4 bordas' })
  @IsOptional() @IsNumber() sangriaMm?: number;

  @ApiPropertyOptional({ enum: SimNao }) @IsOptional() @IsEnum(SimNao) capaComOrelha?: SimNao;
  @ApiPropertyOptional() @IsOptional() @IsString() orelhaEsquerda?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() orelhaDireita?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() pantone?: boolean;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() verniz?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() tipoVernizId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() vernizLocal?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() hotStamping?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() hotStampingLocal?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() brilho?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() textura?: string;

  @ApiPropertyOptional({ enum: RelevoTipo }) @IsOptional() @IsEnum(RelevoTipo) relevo?: RelevoTipo;
  @ApiPropertyOptional() @IsOptional() @IsString() tipoRelevoId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relevoLocal?: string;

  @ApiPropertyOptional({ enum: SimNao }) @IsOptional() @IsEnum(SimNao) facaEspecial?: SimNao;
  @ApiPropertyOptional() @IsOptional() @IsString() tipoFacaEspecialId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() qtdPecas?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() tamanhoAcabamento?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() modoInsite?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() modoProvaCor?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() modoProvaMontada?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() modoPrototipo?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() modoPPS?: boolean;

  @ApiPropertyOptional() @IsOptional() @IsString() ajusteArquivo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() problemasArquivo?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() assinaturaCheckList?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() assinaturaFinalizado?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() assinaturaConferencia?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() provasTubarao?: boolean;
}
