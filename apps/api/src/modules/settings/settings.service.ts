import { Injectable } from '@nestjs/common';
import { promises as fs } from 'fs';
import { AppSettings, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.appSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
  }

  /** O que a tela pode ver: a senha do SMTP NUNCA sai da API (antes ia em texto puro pra
   * qualquer usuário logado) — só se há uma configurada. Quem não é admin não vê nada do SMTP. */
  async getPublico(role: Role) {
    return SettingsService.semSegredos(await this.get(), role);
  }

  /** Senha em branco (ou ausente) mantém a atual — a tela não recebe a senha pra reenviar. */
  async update(dto: UpdateSettingsDto, role: Role) {
    const { smtpPass, jdfDir, pastaTrabalhos, pastaAlteracoes, ...resto } = dto;
    const data = {
      ...(smtpPass ? { ...resto, smtpPass } : resto),
      // em branco = volta ao padrão
      ...(jdfDir !== undefined ? { jdfDir: jdfDir.trim() || null } : {}),
      ...(pastaTrabalhos !== undefined
        ? { pastaTrabalhos: pastaTrabalhos.trim() || null }
        : {}),
      ...(pastaAlteracoes !== undefined
        ? { pastaAlteracoes: pastaAlteracoes.trim() || null }
        : {}),
    };
    const salvo = await this.prisma.appSettings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });
    return SettingsService.semSegredos(salvo, role);
  }

  /** Confere se a API enxerga a pasta dos JDF (a conta do serviço precisa de acesso ao compartilhamento). */
  async testarPastaJdf(pasta: string) {
    const alvo = pasta.trim();
    try {
      const arquivos = (await fs.readdir(alvo)).filter((f) =>
        /^M3Job.+\.jdf$/i.test(f),
      );
      return {
        pasta: alvo,
        acessivel: true,
        arquivos: arquivos.length,
        exemplo: arquivos.sort().at(-1) ?? null,
      };
    } catch (err) {
      return {
        pasta: alvo,
        acessivel: false,
        arquivos: 0,
        exemplo: null,
        erro: (err as NodeJS.ErrnoException).code ?? 'erro',
      };
    }
  }

  private static semSegredos(s: AppSettings, role: Role) {
    const {
      smtpPass,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpFrom,
      ...geral
    } = s;
    if (role !== Role.ADMIN) return geral;
    return {
      ...geral,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpFrom,
      smtpPassConfigurada: !!smtpPass,
    };
  }
}
