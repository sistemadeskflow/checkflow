import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { UpsertFichaDto } from './ficha.dto';

/** Recepção: nº da OP, cliente e endereço de rede do trabalho. */
export class CreateChecklistDto {
  @ApiProperty({ description: 'Nº da OP (qualquer formato)', example: 'R25001' })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  referencia: string;

  @ApiProperty()
  @IsUUID()
  clientId: string;

  @ApiPropertyOptional({
    description: 'Pasta do trabalho na rede — em branco, monta com a pasta-base de Configurações › Geral + nº da OP',
    example: '\\\\servidor\\trabalhos\\R25001',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  enderecoRede?: string;

  @ApiPropertyOptional({ description: 'Modelo de checklist — opcional se houver só um ativo' })
  @IsOptional()
  @IsUUID()
  modeloId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  descricao?: string;

  @ApiPropertyOptional({ type: [String], description: 'O que realizar — ids do Banco Mestre (categoria SERVICO)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('all', { each: true })
  servicosIds?: string[];
}

/** Ajusta o "o que realizar" depois de aberta a OP. */
export class ServicosDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('all', { each: true })
  servicosIds: string[];
}

export class RespostaDto {
  @ApiProperty()
  @IsUUID()
  itemId: string;

  @ApiProperty({ description: "BOOLEAN: 'true'/'false' · STATUS: OK/PROBLEMA/NA · TEXT: livre" })
  @IsString()
  @MaxLength(2000)
  valor: string;
}

export class ConcluirRodadaDto {
  @ApiProperty({ type: [RespostaDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RespostaDto)
  respostas: RespostaDto[];

  @ApiPropertyOptional({ type: [String], description: 'Divergências do orçado (JDF) × ficha vistas no preenchimento, ex. "Total de páginas: orçado 40 × ficha 44" — viram problema de estrutura' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  divergenciasOrcado?: string[];

  @ApiPropertyOptional({ description: 'Arquivo E estrutura com problema: setor que recebe a parte do arquivo (padrão: conferência do modelo)' })
  @IsOptional()
  @IsUUID()
  destinoArquivoId?: string;

  @ApiPropertyOptional({ description: 'Arquivo E estrutura com problema: setor que recebe a parte da estrutura (padrão: conferência do modelo)' })
  @IsOptional()
  @IsUUID()
  destinoEstruturaId?: string;
}

export class NotifyClientDto {
  @ApiProperty({ enum: ['EMAIL', 'WHATSAPP'], description: 'EMAIL envia pelo servidor; WHATSAPP só registra (o envio é pelo link wa.me)' })
  @IsIn(['EMAIL', 'WHATSAPP'])
  channel: 'EMAIL' | 'WHATSAPP';

  @ApiPropertyOptional({ description: 'Contato do cliente — se omitido, usa o principal' })
  @IsOptional()
  @IsUUID()
  contactId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  message: string;
}

/** Correção de checklist já concluído: ficha + respostas inteiras e o porquê. */
export class CorrigirChecklistDto {
  @ApiProperty({ type: UpsertFichaDto })
  @ValidateNested()
  @Type(() => UpsertFichaDto)
  ficha: UpsertFichaDto;

  @ApiProperty({ type: [RespostaDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RespostaDto)
  respostas: RespostaDto[];

  @ApiProperty({ description: 'Por que está corrigindo (vai para a linha do tempo)' })
  @IsString()
  @MinLength(3, { message: 'Informe o motivo da correção' })
  @MaxLength(1000)
  motivo: string;

  @ApiPropertyOptional({ type: [String], description: 'Divergências do orçado (JDF) × ficha vistas no preenchimento, ex. "Total de páginas: orçado 40 × ficha 44" — viram problema de estrutura' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  divergenciasOrcado?: string[];
}
/** Serviço do "O que realizar" marcado como feito. */
export class ServicoRealizadoDto {
  @ApiPropertyOptional({ example: 'Prova enviada pelo motoboy' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}
