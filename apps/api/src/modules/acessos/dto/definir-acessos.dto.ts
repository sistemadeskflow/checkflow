import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsUUID, ValidateNested } from 'class-validator';
import { NivelAcessoSetor } from '@prisma/client';

export class AcessoSetorDto {
  @ApiProperty()
  @IsUUID()
  sectorId: string;

  @ApiProperty({ enum: NivelAcessoSetor })
  @IsEnum(NivelAcessoSetor)
  nivel: NivelAcessoSetor;
}

export class DefinirAcessosDto {
  @ApiProperty({ type: [AcessoSetorDto], description: 'Substitui todos os acessos do usuário; setor ausente = sem acesso' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AcessoSetorDto)
  acessos: AcessoSetorDto[];
}
