import { NestFactory } from '@nestjs/core';
import { APP_OPTIONS } from './app-options.js';
import { AppModule } from './app.module.js';
import { AppConfig } from './config/app-config.service.js';
import { configureApp } from './configure-app.js';

const app = await NestFactory.create(AppModule, APP_OPTIONS);
configureApp(app);

await app.listen(app.get(AppConfig).port);
