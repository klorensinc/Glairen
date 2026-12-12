import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as Joi from 'joi';
import { ThrottlerModule } from '@nestjs/throttler';
import { HealthModule } from './health/health.module';
import { IdentityModule } from './identity/identity.module';
import { AiModule } from './ai/ai.module';
import { MemoryModule } from './memory/memory.module';
import { UsageModule } from './usage/usage.module';
import { PrismaService } from './prisma.service';

@Module({
  providers: [PrismaService],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', validationSchema: Joi.object({
      NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
      PORT: Joi.number().port().default(3000), API_PREFIX: Joi.string().default('api/v1'),
      DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }).required(),
      REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).required(),
      APP_SECRET: Joi.string().min(32).required(), CORS_ORIGINS: Joi.string().default('http://localhost:5500'),
    }) }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    HealthModule, IdentityModule, AiModule, MemoryModule, UsageModule,
  ],
})
export class AppModule {}
