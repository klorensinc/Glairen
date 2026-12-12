import { Body, Controller, Get, Post, Req, UseGuards, Param, Delete } from '@nestjs/common';
import { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { IdentityService } from './identity.service';
import { RegisterDto,LoginDto,EmailDto,TokenDto,ResetPasswordDto,RefreshDto,ChangePasswordDto,DeleteAccountDto } from './auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
@Controller('identity') export class IdentityController { constructor(private auth:IdentityService){}
 private meta(req:Request){return {ip:req.ip,userAgent:req.headers['user-agent']};}
 @Post('register') @Throttle({default:{limit:5,ttl:60000}}) register(@Body() dto:RegisterDto,@Req() req:Request){return this.auth.register(dto,req.ip);}
 @Post('verify-email') verify(@Body() dto:TokenDto){return this.auth.verifyEmail(dto.token);}
 @Post('login') @Throttle({default:{limit:5,ttl:60000}}) login(@Body() dto:LoginDto,@Req() req:Request){return this.auth.login(dto.email,dto.password,this.meta(req));}
 @Post('refresh') @Throttle({default:{limit:20,ttl:60000}}) refresh(@Body() dto:RefreshDto,@Req() req:Request){return this.auth.refresh(dto.refreshToken,req.ip);}
 @Post('logout') logout(@Body() dto:RefreshDto){return this.auth.logout(dto.refreshToken);}
 @Post('forgot-password') @Throttle({default:{limit:3,ttl:60000}}) forgot(@Body() dto:EmailDto){return this.auth.forgotPassword(dto.email);}
 @Post('reset-password') reset(@Body() dto:ResetPasswordDto){return this.auth.resetPassword(dto.token,dto.password);}
 @UseGuards(JwtAuthGuard) @Get('export') exportAccount(@Req() req:any){return this.auth.exportAccount(req.user.id);}
 @UseGuards(JwtAuthGuard) @Post('delete-account') deleteAccount(@Req() req:any,@Body() dto:DeleteAccountDto){return this.auth.deleteAccount(req.user.id,dto.password);}
 @UseGuards(JwtAuthGuard) @Post('change-password') changePassword(@Req() req:any,@Body() dto:ChangePasswordDto){return this.auth.changePassword(req.user.id,dto.currentPassword,dto.newPassword);}
 @UseGuards(JwtAuthGuard) @Get('sessions') sessions(@Req() req:any){return this.auth.sessions(req.user.id);}
 @UseGuards(JwtAuthGuard) @Delete('sessions/:id') revoke(@Req() req:any,@Param('id') id:string){return this.auth.revokeSession(req.user.id,id);}
 @UseGuards(JwtAuthGuard) @Post('logout-all') logoutAll(@Req() req:any){return this.auth.logoutAll(req.user.id);}
}
