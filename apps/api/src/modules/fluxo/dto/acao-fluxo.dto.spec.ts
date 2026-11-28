import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CreateAcaoFluxoDto, UpdateAcaoFluxoDto } from './acao-fluxo.dto';

// mesma configuração do main.ts
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const validar = (metatype: ArgumentMetadata['metatype'], corpo: unknown) => pipe.transform(corpo, { type: 'body', metatype });

/** Exatamente o que a tela "Nova ação" (Configurações › Fluxo) envia. */
const daTela = () => ({
  nome: 'Encaminhar ao Orçamento',
  setorOrigemId: randomUUID(),
  statusOrigem: ['ABERTA'],
  efeito: 'ENCAMINHAR',
  setorDestinoId: randomUUID(),
  exigeComentario: true,
  cor: 'accent',
  ordem: 5,
  ativo: true,
  campos: [],
});

describe('DTO de ação do fluxo', () => {
  it('aceita a criação como a tela envia (com "Ativa")', async () => {
    await expect(validar(CreateAcaoFluxoDto, daTela())).resolves.toMatchObject({ nome: 'Encaminhar ao Orçamento', ativo: true });
  });

  it('aceita a edição como a tela envia', async () => {
    await expect(validar(UpdateAcaoFluxoDto, { ...daTela(), ativo: false })).resolves.toMatchObject({ ativo: false });
  });

  it('continua recusando campo desconhecido', async () => {
    await expect(validar(CreateAcaoFluxoDto, { ...daTela(), qualquer: 1 })).rejects.toThrow(BadRequestException);
  });
});
