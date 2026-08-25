import { Module } from '@nestjs/common';
import { ClientConfigController } from './config.controller';

@Module({ controllers: [ClientConfigController] })
export class ClientConfigModule {}
