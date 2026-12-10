import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

export class CreateSectorDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({ description: 'Quem executa neste setor pode registrar a aprovação do cliente' })
  @IsOptional()
  @IsBoolean()
  registraAprovacao?: boolean;

  @ApiPropertyOptional({ description: 'Setor que fala com o cliente: mostra "Marcar como avisado" no quadro' })
  @IsOptional()
  @IsBoolean()
  avisaCliente?: boolean;

  @ApiPropertyOptional({ description: 'Quem executa neste setor marca os serviços da OP como realizados' })
  @IsOptional()
  @IsBoolean()
  marcaServicos?: boolean;

  @ApiPropertyOptional({ description: 'Quem executa neste setor cria a pasta da revisão na rede, envia e apaga arquivos' })
  @IsOptional()
  @IsBoolean()
  gerenciaArquivos?: boolean;
}
