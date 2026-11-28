import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ description: 'Servidor SMTP usado pra enviar aviso por e-mail ao cliente' })
  @IsOptional()
  @IsString()
  smtpHost?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  smtpPort?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  smtpSecure?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  smtpUser?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  smtpPass?: string;

  @ApiPropertyOptional({ description: 'Remetente exibido no e-mail, ex.: "Gráfica X <contato@grafica.com>"' })
  @IsOptional()
  @IsString()
  smtpFrom?: string;

  @ApiPropertyOptional({ description: 'Pasta dos JDF do Metrics, ex.: \\\\metrics01\\Metrics\\RunningVersion\\Server\\bin\\JDF' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  jdfDir?: string;

  @ApiPropertyOptional({ description: 'Quadro de alterações: aguardando há mais que isso (horas) fica vermelho' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  alertaAlteracaoHoras?: number;
}

export class TestarPastaJdfDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  pasta!: string;
}
