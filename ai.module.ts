import { Module } from '@nestjs/common';

// Provider adapters and orchestration are isolated here. Credentials must be read
// from server environment/secrets and must never be returned to the browser.
@Module({})
export class AiModule {}
