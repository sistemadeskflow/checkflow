import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** Recado para o card que está em outro setor (não move a pendência). */
export class EnviarRecadoDto {
  @ApiProperty({
    example:
      'Orçamento vai ser revisto, mas pode imprimir as provas e mandar para aprovação',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  texto!: string;
}

/** "Ciente" do setor que recebeu, com resposta opcional. */
export class CienteRecadoDto {
  @ApiPropertyOptional({ example: 'Ok, provas saem hoje à tarde' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resposta?: string;
}
