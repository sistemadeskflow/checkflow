import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsString, IsUUID, MinLength, ValidateIf } from 'class-validator';

/** Entra por `email` OU pelo `userId` do cartão da tela de login (a lista pública de usuários
 * não expõe mais o e-mail). */
export class LoginDto {
  @ApiPropertyOptional()
  @ValidateIf((o: LoginDto) => !o.userId)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @ValidateIf((o: LoginDto) => !o.email)
  @IsUUID()
  userId?: string;

  @ApiProperty()
  @IsString()
  @MinLength(4)
  password: string;
}
