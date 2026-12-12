import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
@Injectable() export class JwtAuthGuard implements CanActivate { constructor(private jwt:JwtService,private cfg:ConfigService){} async canActivate(ctx:ExecutionContext){const req=ctx.switchToHttp().getRequest(); const h=req.headers.authorization||''; if(!h.startsWith('Bearer ')) throw new UnauthorizedException(); try{const p=await this.jwt.verifyAsync(h.slice(7)); req.user={id:p.sub,role:p.role}; return true;}catch{throw new UnauthorizedException();}}}
