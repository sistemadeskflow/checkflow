import { Controller, Get } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { version } = require('../../package.json') as { version: string };

@Controller()
export class AppController {
  @Get('health')
  health() {
    return { status: 'ok', version, uptimeSeconds: Math.round(process.uptime()) };
  }
}
