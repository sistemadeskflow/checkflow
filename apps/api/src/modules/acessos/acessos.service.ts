import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { NivelAcessoSetor, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { DefinirAcessosDto } from './dto/definir-acessos.dto';

/** Perfis com acesso total a todos os setores, sem configuração. */
export const ACESSO_TOTAL: Role[] = [Role.ADMIN, Role.GESTOR];

type Nivel = NivelAcessoSetor | null;
/** Permissões por setor, marcadas em Configurações › Setores. */
export type PermissaoSetor = 'avisaCliente' | 'gerenciaArquivos';

const O_QUE_FAZ: Record<PermissaoSetor, string> = {
  avisaCliente: 'avisa o cliente',
  gerenciaArquivos: 'mexe nos arquivos da pasta da revisão',
};

type Quem = Pick<AuthenticatedUser, 'id' | 'role'>;

/**
 * Quem vê e quem age em cada setor (mesma regra do Deskflow):
 * - Admin e Gestor: EXECUTAR em todos;
 * - o setor do próprio usuário (`User.sectorId`): sempre EXECUTAR;
 * - os demais setores: o que o administrador definiu em `AcessoSetor`;
 * - sem nada disso: sem acesso.
 */
@Injectable()
export class AcessosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async nivel(user: Quem, sectorId: string): Promise<Nivel> {
    if (ACESSO_TOTAL.includes(user.role)) return NivelAcessoSetor.EXECUTAR;
    const u = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { sectorId: true, acessosSetor: { where: { sectorId }, select: { nivel: true } } },
    });
    if (!u) return null;
    if (u.sectorId === sectorId) return NivelAcessoSetor.EXECUTAR;
    return u.acessosSetor[0]?.nivel ?? null;
  }

  /** Barra quem não pode: VISUALIZAR aceita quem só vê; EXECUTAR exige executar. */
  async exigir(user: Quem, sectorId: string, precisa: NivelAcessoSetor = NivelAcessoSetor.EXECUTAR) {
    const nivel = await this.nivel(user, sectorId);
    if (!nivel) throw new ForbiddenException('Você não tem acesso a este setor');
    if (precisa === NivelAcessoSetor.EXECUTAR && nivel !== NivelAcessoSetor.EXECUTAR) {
      throw new ForbiddenException('Você só pode visualizar este setor — não pode agir aqui');
    }
    return nivel;
  }

  /** Setores visíveis ao usuário, com o nível de cada um (na ordem dos setores). */
  async setoresDoUsuario(user: Quem) {
    const setores = await this.prisma.sector.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { id: true, name: true } });
    if (ACESSO_TOTAL.includes(user.role)) return setores.map((s) => ({ ...s, nivel: NivelAcessoSetor.EXECUTAR }));
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { sectorId: true, acessosSetor: true } });
    const porSetor = new Map((u?.acessosSetor ?? []).map((a) => [a.sectorId, a.nivel]));
    return setores
      .map((s) => ({ ...s, nivel: s.id === u?.sectorId ? NivelAcessoSetor.EXECUTAR : (porSetor.get(s.id) ?? null) }))
      .filter((s): s is typeof s & { nivel: NivelAcessoSetor } => s.nivel !== null);
  }

  /** Ids dos setores em que o usuário pode agir. */
  async setoresExecutaveis(user: Quem): Promise<string[]> {
    return (await this.setoresDoUsuario(user)).filter((s) => s.nivel === NivelAcessoSetor.EXECUTAR).map((s) => s.id);
  }

  /** Barra quem não executa em nenhum setor marcado com a permissão (a gestão sempre pode). */
  async exigirPermissao(user: Quem, permissao: PermissaoSetor) {
    if (ACESSO_TOTAL.includes(user.role)) return;
    const ids = await this.setoresExecutaveis(user);
    const liberados = await this.prisma.sector.findMany({
      where: { [permissao]: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    if (liberados.some((s) => ids.includes(s.id))) return;
    throw new ForbiddenException(
      liberados.length
        ? `Só quem executa em ${liberados.map((s) => s.name).join(' ou ')} ${O_QUE_FAZ[permissao]}`
        : `Nenhum setor está liberado: ninguém ${O_QUE_FAZ[permissao]} (Configurações › Setores)`,
    );
  }

  /** Para a tela do administrador: acessos configurados do usuário (sem o setor próprio). */
  async doUsuario(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, sectorId: true, acessosSetor: { select: { sectorId: true, nivel: true } } } });
    if (!u) throw new NotFoundException('Usuário não encontrado');
    return { acessoTotal: ACESSO_TOTAL.includes(u.role), sectorId: u.sectorId, acessos: u.acessosSetor };
  }

  /** Substitui os acessos do usuário. O setor próprio é ignorado (é sempre EXECUTAR). */
  async definir(userId: string, dto: DefinirAcessosDto, actor: AuthenticatedUser) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, sectorId: true } });
    if (!u) throw new NotFoundException('Usuário não encontrado');
    const ids = dto.acessos.map((a) => a.sectorId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Setor repetido na lista de acessos');
    const acessos = dto.acessos.filter((a) => a.sectorId !== u.sectorId);
    await this.prisma.$transaction([
      this.prisma.acessoSetor.deleteMany({ where: { userId } }),
      this.prisma.acessoSetor.createMany({ data: acessos.map((a) => ({ userId, sectorId: a.sectorId, nivel: a.nivel })) }),
    ]);
    await this.auditLog.log({
      actor,
      action: 'USER_SECTOR_ACCESS_UPDATED',
      entityType: 'User',
      entityId: userId,
      entitySnapshot: { name: u.name, acessos },
    });
    return this.doUsuario(userId);
  }
}
