import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: [process.env.CORS_ORIGIN ?? 'http://localhost:5173', 'http://localhost:8081'] });
  const openApi = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('EventHub API').setVersion('1.0').addBearerAuth().build());
  SwaggerModule.setup('api/docs', app, openApi);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
