import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MessageTemplateTrigger } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateMessageTemplateDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  name: string;

  @ApiProperty({ description: 'Aceita os tokens {cliente} {op} {situacao} {mensagem}' })
  @IsString()
  @MinLength(1)
  content: string;

  @ApiPropertyOptional({
    enum: MessageTemplateTrigger,
    description: 'Marca este modelo como o usado automaticamente num dos pontos de disparo — no máximo um modelo por gatilho',
  })
  @IsOptional()
  @IsEnum(MessageTemplateTrigger)
  trigger?: MessageTemplateTrigger | null;
}
