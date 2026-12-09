import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MeioAprovacao, ResultadoAprovacao } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Registrar que o cliente aprovou (ou não) os arquivos. */
export class RegistrarAprovacaoDto {
  @ApiProperty({ enum: ResultadoAprovacao })
  @IsEnum(ResultadoAprovacao)
  resultado!: ResultadoAprovacao;

  @ApiProperty({
    enum: MeioAprovacao,
    description: 'Como o cliente aprovou (InSite, prova de cor, e-mail…)',
  })
  @IsEnum(MeioAprovacao)
  meio!: MeioAprovacao;

  @ApiPropertyOptional({
    description:
      'Quando o cliente aprovou (padrão: agora). Não pode ser no futuro.',
  })
  @IsOptional()
  @IsISO8601()
  aprovadoEm?: string;

  @ApiPropertyOptional({
    description: 'Contato do cadastro do cliente que aprovou',
  })
  @IsOptional()
  @IsUUID()
  aprovadorContatoId?: string;

  @ApiPropertyOptional({
    description: 'Nome de quem aprovou (quando não é um contato cadastrado)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  aprovadorNome?: string;

  @ApiPropertyOptional({
    description:
      'Versão aprovada: 0 = arquivo original, n = REV n (padrão: a mais recente)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  revisao?: number;

  @ApiPropertyOptional({
    description: 'Obrigatória em "aprovado com ressalva" e "reprovado"',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao?: string;
}

export class DesfazerAprovacaoDto {
  @ApiProperty({
    description: 'Por que o registro está sendo desfeito (fica no histórico)',
  })
  @IsString()
  @MinLength(3, { message: 'Informe o motivo' })
  @MaxLength(1000)
  motivo!: string;
}
