import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Liveness/readiness probe.
 *
 * Deliberately mounted OUTSIDE the /api/v1 prefix: both Dockerfile.api's
 * HEALTHCHECK and compose's `depends_on: service_healthy` hit /health directly.
 * Moving it under the prefix silently breaks container orchestration.
 */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<{ status: string; database: string; uptimeSeconds: number }> {
    // A probe that only proves the process is alive would keep a database-less
    // API in rotation. Round-trip the DB so readiness means genuinely ready.
    let database = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    return {
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
