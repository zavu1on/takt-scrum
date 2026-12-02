import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { healthResponseSchema } from '@takt/contracts';
import { PrismaHealthIndicator } from './prisma.health.js';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: PrismaHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOkResponse({ standardSchema: healthResponseSchema })
  check() {
    return this.health.check([() => this.db.isHealthy('database')]);
  }
}
