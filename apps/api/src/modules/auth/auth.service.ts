import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthenticatedUser } from './types/authenticated-user.type';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async validateCredentials(quem: { email: string } | { id: string }, password: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({ where: quem });
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Credenciais inválidas');
    }
    return { id: user.id, name: user.name, email: user.email, role: user.role, sectorId: user.sectorId };
  }

  issueToken(user: AuthenticatedUser): string {
    return this.jwtService.sign({ sub: user.id, role: user.role });
  }

  listOperators() {
    return this.prisma.user.findMany({
      where: { active: true },
      // Rota pública (tela de login, antes de entrar): sem e-mail — só o que o cartão mostra.
      select: { id: true, name: true, role: true, jobTitle: true, sector: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
  }
}
