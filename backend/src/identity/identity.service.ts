import { Injectable, UnauthorizedException, ConflictException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma.service';
import { EmailService } from './email.service';

const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const opaque=()=>randomBytes(48).toString('base64url');
@Injectable() export class IdentityService {
 constructor(private db:PrismaService, private jwt:JwtService, private cfg:ConfigService, private mail:EmailService) {}
 private async audit(action:string,userId?:string,ip?:string){ await this.db.auditLog.create({data:{action,userId,ipAddress:ip}}); }
 async register(input:{email:string;password:string;displayName?:string},ip?:string){
  const email=input.email.trim().toLowerCase(); if(await this.db.user.findUnique({where:{email}})) throw new ConflictException('Bu e-poçtla hesab mövcuddur');
  const user=await this.db.user.create({data:{email,passwordHash:await argon2.hash(input.password,{type:argon2.argon2id}),displayName:input.displayName?.trim(),status:'PENDING'}});
  const token=opaque(); await this.db.emailVerificationToken.create({data:{userId:user.id,tokenHash:hash(token),expiresAt:new Date(Date.now()+24*3600_000)}});
  const url=`${this.cfg.get('APP_PUBLIC_URL')}/verify-email?token=${encodeURIComponent(token)}`;
  try { await this.mail.send(email,'Glairen e-poçt təsdiqi',`Hesabınızı təsdiqləmək üçün linki açın: ${url}\nLink 24 saat etibarlıdır.`); } catch(e){ await this.db.user.delete({where:{id:user.id}}); throw e; }
  await this.audit('REGISTER',user.id,ip); return {message:'Qeydiyyat tamamlandı. E-poçtunuzu təsdiqləyin.'};
 }
 async verifyEmail(token:string){ const row=await this.db.emailVerificationToken.findUnique({where:{tokenHash:hash(token)},include:{user:true}}); if(!row||row.usedAt||row.expiresAt<new Date()) throw new BadRequestException('Təsdiq linki etibarsızdır və ya müddəti bitib'); if(row.user.status!=='PENDING') throw new BadRequestException('Hesab artıq təsdiqlənib'); await this.db.$transaction([this.db.emailVerificationToken.update({where:{id:row.id},data:{usedAt:new Date()}}),this.db.user.update({where:{id:row.userId},data:{status:'ACTIVE'}})]); await this.audit('EMAIL_VERIFIED',row.userId); return {message:'E-poçt təsdiqləndi'}; }
 async login(email:string,password:string,meta:{ip?:string;userAgent?:string}){ const user=await this.db.user.findUnique({where:{email:email.trim().toLowerCase()}}); if(!user||!(await argon2.verify(user.passwordHash,password))) throw new UnauthorizedException('E-poçt və ya şifrə yanlışdır'); if(user.status!=='ACTIVE') throw new ForbiddenException('Daxil olmaq üçün əvvəlcə e-poçtunuzu təsdiqləyin'); const refreshToken=opaque(); const session=await this.db.session.create({data:{userId:user.id,refreshTokenHash:hash(refreshToken),expiresAt:new Date(Date.now()+30*24*3600_000),userAgent:meta.userAgent?.slice(0,500),ipAddress:meta.ip}}); await this.audit('LOGIN',user.id,meta.ip); return {accessToken:await this.jwt.signAsync({sub:user.id,role:user.role}),expiresIn:900,refreshToken,sessionId:session.id,user:{id:user.id,email:user.email,displayName:user.displayName,role:user.role}}; }
 async refresh(token:string,ip?:string){ const tokenHash=hash(token); const row=await this.db.session.findFirst({where:{OR:[{refreshTokenHash:tokenHash},{previousRefreshTokenHash:tokenHash}]},include:{user:true}}); if(!row) throw new UnauthorizedException('Sessiya etibarsızdır'); if(row.previousRefreshTokenHash===tokenHash){await this.db.session.update({where:{id:row.id},data:{revokedAt:new Date()}}); await this.audit('REFRESH_TOKEN_REUSE',row.userId,ip); throw new UnauthorizedException('Refresh token təkrar istifadə edilib; sessiya ləğv edildi');} if(row.revokedAt||row.expiresAt<new Date()||row.user.status!=='ACTIVE') throw new UnauthorizedException('Sessiya etibarsızdır'); const next=opaque(); await this.db.session.update({where:{id:row.id},data:{previousRefreshTokenHash:row.refreshTokenHash,refreshTokenHash:hash(next),lastUsedAt:new Date(),expiresAt:new Date(Date.now()+30*24*3600_000)}}); return {accessToken:await this.jwt.signAsync({sub:row.userId,role:row.user.role}),expiresIn:900,refreshToken:next}; }
 async logout(token:string){ await this.db.session.updateMany({where:{refreshTokenHash:hash(token),revokedAt:null},data:{revokedAt:new Date()}}); return {message:'Sessiya bağlandı'}; }
 async sessions(userId:string){return this.db.session.findMany({where:{userId,revokedAt:null,expiresAt:{gt:new Date()}},select:{id:true,createdAt:true,lastUsedAt:true,expiresAt:true,userAgent:true,ipAddress:true},orderBy:{lastUsedAt:'desc'}});}
 async revokeSession(userId:string,id:string){const r=await this.db.session.updateMany({where:{id,userId,revokedAt:null},data:{revokedAt:new Date()}}); if(!r.count) throw new BadRequestException('Sessiya tapılmadı'); return {message:'Sessiya ləğv edildi'};}
 async logoutAll(userId:string){await this.db.session.updateMany({where:{userId,revokedAt:null},data:{revokedAt:new Date()}});return {message:'Bütün sessiyalar bağlandı'};}
 async forgotPassword(email:string){const user=await this.db.user.findUnique({where:{email:email.trim().toLowerCase()}}); if(user&&user.status==='ACTIVE'){const token=opaque(); await this.db.passwordResetToken.create({data:{userId:user.id,tokenHash:hash(token),expiresAt:new Date(Date.now()+30*60_000)}}); const url=`${this.cfg.get('APP_PUBLIC_URL')}/reset-password?token=${encodeURIComponent(token)}`; await this.mail.send(user.email,'Glairen şifrə bərpası',`Şifrənizi yeniləmək üçün: ${url}\nLink 30 dəqiqə etibarlıdır.`); await this.audit('PASSWORD_RESET_REQUESTED',user.id);} return {message:'Əgər bu e-poçtla aktiv hesab varsa, bərpa təlimatı göndərildi'}; }
 async resetPassword(token:string,password:string){const row=await this.db.passwordResetToken.findUnique({where:{tokenHash:hash(token)}}); if(!row||row.usedAt||row.expiresAt<new Date()) throw new BadRequestException('Bərpa linki etibarsızdır və ya müddəti bitib'); const ph=await argon2.hash(password,{type:argon2.argon2id}); await this.db.$transaction([this.db.passwordResetToken.update({where:{id:row.id},data:{usedAt:new Date()}}),this.db.user.update({where:{id:row.userId},data:{passwordHash:ph}}),this.db.session.updateMany({where:{userId:row.userId,revokedAt:null},data:{revokedAt:new Date()}})]); await this.audit('PASSWORD_RESET',row.userId); return {message:'Şifrə yeniləndi. Yenidən daxil olun.'};}
 async changePassword(userId:string,current:string,next:string){const u=await this.db.user.findUniqueOrThrow({where:{id:userId}}); if(!(await argon2.verify(u.passwordHash,current))) throw new UnauthorizedException('Cari şifrə yanlışdır'); await this.db.user.update({where:{id:userId},data:{passwordHash:await argon2.hash(next,{type:argon2.argon2id})}}); await this.db.session.updateMany({where:{userId,revokedAt:null},data:{revokedAt:new Date()}}); await this.audit('PASSWORD_CHANGED',userId); return {message:'Şifrə dəyişdirildi. Təhlükəsizlik üçün bütün sessiyalar bağlandı.'};}
 async exportAccount(userId:string){
  const user=await this.db.user.findUniqueOrThrow({where:{id:userId},select:{id:true,email:true,displayName:true,status:true,role:true,createdAt:true,conversations:{select:{id:true,title:true,createdAt:true,updatedAt:true,messages:{select:{id:true,role:true,content:true,model:true,createdAt:true},orderBy:{createdAt:'asc'}}},orderBy:{updatedAt:'desc'}},usageEvents:{select:{provider:true,model:true,inputTokens:true,outputTokens:true,createdAt:true},orderBy:{createdAt:'desc'}}}});
  return {exportedAt:new Date().toISOString(),account:user};
 }
 async deleteAccount(userId:string,password:string){
  const user=await this.db.user.findUniqueOrThrow({where:{id:userId}}); if(!(await argon2.verify(user.passwordHash,password))) throw new UnauthorizedException('Şifrə yanlışdır');
  await this.db.user.update({where:{id:userId},data:{status:'DELETED',email:`deleted+${userId}@invalid.local`,passwordHash:await argon2.hash(randomBytes(48).toString('hex'),{type:argon2.argon2id}),displayName:null}});
  await this.db.session.updateMany({where:{userId,revokedAt:null},data:{revokedAt:new Date()}}); await this.audit('ACCOUNT_DELETED',userId);
  return {message:'Hesab deaktiv edildi və şəxsi profil məlumatları anonimləşdirildi'};
 }

}
