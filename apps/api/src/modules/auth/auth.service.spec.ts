import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { prisma, cleanDatabase } from '../../test-utils/db';

describe('AuthService — lista pública da tela de login e login pelo cartão (integração)', () => {
  const service = new AuthService(prisma as unknown as PrismaService, new JwtService({ secret: 'teste' }));

  async function usuario(email: string) {
    return prisma.user.create({ data: { name: 'Operador Teste', email, passwordHash: await bcrypt.hash('senha123', 4), role: Role.USUARIO } });
  }

  afterEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('a lista pública (sem login) não expõe o e-mail', async () => {
    await usuario(`op-${Date.now()}@teste.com`);
    const lista = await service.listOperators();
    expect(lista.length).toBeGreaterThan(0);
    for (const u of lista) expect(u).not.toHaveProperty('email');
  });

  it('entra pelo id do cartão ou pelo e-mail; senha errada recusa', async () => {
    const email = `op-${Date.now()}@teste.com`;
    const u = await usuario(email);
    await expect(service.validateCredentials({ id: u.id }, 'senha123')).resolves.toMatchObject({ id: u.id });
    await expect(service.validateCredentials({ email }, 'senha123')).resolves.toMatchObject({ id: u.id });
    await expect(service.validateCredentials({ id: u.id }, 'errada')).rejects.toThrow(UnauthorizedException);
  });
});
