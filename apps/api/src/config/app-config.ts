import { Injectable } from '@nestjs/common';
import { loadEnv, type Env } from './env';

/** Validated configuration, resolved once at boot and injected where needed. */
@Injectable()
export class AppConfig {
  readonly env: Env;

  constructor() {
    this.env = loadEnv();
  }
}
