import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma.service';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { EmailService } from './email.service';
import { JwtAuthGuard } from './jwt-auth.guard';
@Module({imports:[JwtModule.registerAsync({inject:[ConfigService],useFactory:(c:ConfigService)=>({secret:c.getOrThrow<string>('APP_SECRET'),signOptions:{expiresIn:'15m',issuer:'glairen',audience:'glairen-api'}})})],controllers:[IdentityController],providers:[IdentityService,EmailService,PrismaService,JwtAuthGuard],exports:[JwtModule,JwtAuthGuard]}) export class IdentityModule {}
