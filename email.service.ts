import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
@Injectable() export class EmailService {
 constructor(private config: ConfigService) {}
 async send(to: string, subject: string, text: string) {
  const host=this.config.get<string>('SMTP_HOST'); const user=this.config.get<string>('SMTP_USER'); const pass=this.config.get<string>('SMTP_PASS');
  if (!host || !user || !pass) throw new ServiceUnavailableException('E-poçt xidməti konfiqurasiya edilməyib');
  const transport=nodemailer.createTransport({host,port:this.config.get<number>('SMTP_PORT',587),secure:this.config.get('SMTP_SECURE','false')==='true',auth:{user,pass}});
  await transport.sendMail({from:this.config.get('SMTP_FROM',user),to,subject,text});
 }
}
