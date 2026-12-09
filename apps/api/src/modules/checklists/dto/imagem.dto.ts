import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class NovaImagemDto {
  /** conteúdo em base64 (aceita também o data URL inteiro: `data:image/png;base64,...`) */
  @IsString()
  @MaxLength(12 * 1024 * 1024)
  base64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  legenda?: string;

  /** nome do elemento da ficha (Capa, Miolo…) */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  elemento?: string;

  /** print de uma alteração do cliente (REVn) */
  @IsOptional()
  @IsUUID()
  alteracaoId?: string;

  /** comprovante de uma aprovação do cliente */
  @IsOptional()
  @IsUUID()
  aprovacaoId?: string;
}
