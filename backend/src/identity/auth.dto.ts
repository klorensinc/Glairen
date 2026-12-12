import { IsEmail, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
export class RegisterDto { @IsEmail() @MaxLength(320) email!: string; @IsString() @MinLength(12) @MaxLength(128) password!: string; @IsOptional() @IsString() @MaxLength(80) displayName?: string; }
export class LoginDto { @IsEmail() email!: string; @IsString() @MinLength(1) @MaxLength(128) password!: string; }
export class EmailDto { @IsEmail() email!: string; }
export class TokenDto { @IsString() @MinLength(32) @MaxLength(512) token!: string; }
export class ResetPasswordDto extends TokenDto { @IsString() @MinLength(12) @MaxLength(128) password!: string; }
export class RefreshDto { @IsString() @MinLength(32) @MaxLength(512) refreshToken!: string; }

export class ChangePasswordDto { @IsString() @MinLength(1) @MaxLength(128) currentPassword!: string; @IsString() @MinLength(12) @MaxLength(128) newPassword!: string; }

export class DeleteAccountDto { @IsString() @MinLength(1) @MaxLength(128) password!: string; }
