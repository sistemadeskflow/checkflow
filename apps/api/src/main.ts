import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { corsOrigem } from './common/origens-permitidas';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // prints colados na OP vão em base64 no JSON (até 8 MB de imagem ≈ 11 MB em base64)
  app.useBodyParser('json', { limit: '12mb' });

  app.use(cookieParser());
  app.enableCors({
    // esta máquina e outros PCs da rede local (common/origens-permitidas.ts)
    origin: corsOrigem,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.setGlobalPrefix('api');

  // Documentação da API só fora de produção — numa instalação real ela mapeava todas as rotas
  // pra qualquer um na rede, sem login.
  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('DeskFlow Novo API')
      .setDescription('Rotas de produção, Kanban por setor, checklist e contagem de tempo')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
