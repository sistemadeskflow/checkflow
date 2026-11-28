import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../core/prisma/prisma.service';

/** Envia e-mail via SMTP. A configuração pode vir de dois lugares — o `AppSettings` no
 * banco (editável em Configurações Gerais, sem precisar mexer no servidor a cada
 * instalação) tem prioridade; se estiver vazio, cai pras variáveis de ambiente (SMTP_HOST
 * etc.) como alternativa pra quem preferir configurar por `.env`. Sem nenhuma das duas, o
 * app continua funcionando normalmente — só a ação de enviar e-mail falha com uma mensagem
 * clara, em vez de derrubar o servidor na inicialização. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async getConfig() {
    const settings = await this.prisma.appSettings.findUnique({ where: { id: 1 } });

    const host = settings?.smtpHost || process.env.SMTP_HOST;
    const port = settings?.smtpPort || (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined);
    const user = settings?.smtpUser || process.env.SMTP_USER;
    const pass = settings?.smtpPass || process.env.SMTP_PASS;
    const secure = settings?.smtpHost ? settings.smtpSecure : process.env.SMTP_SECURE === 'true';
    const from = settings?.smtpFrom || process.env.SMTP_FROM || user;

    if (!host || !port || !user || !pass) {
      throw new BadRequestException(
        'Envio de e-mail não configurado — defina o servidor SMTP em Configurações Gerais (ou SMTP_HOST/PORT/USER/PASS no .env da API).',
      );
    }

    return { host, port, user, pass, secure, from };
  }

  async send(params: { to: string; subject: string; text: string }) {
    const config = await this.getConfig();
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
    });

    try {
      await transporter.sendMail({ from: config.from, to: params.to, subject: params.subject, text: params.text });
    } catch (err) {
      this.logger.error(`Falha ao enviar e-mail para ${params.to}`, err instanceof Error ? err.stack : undefined);
      throw new BadRequestException('Falha ao enviar e-mail — confira as configurações de SMTP');
    }
  }
}
