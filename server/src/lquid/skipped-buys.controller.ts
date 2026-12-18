import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { SkippedBuysService } from './skipped-buys.service';

/** Skipped buys: what they would have done (LQ-6, docs/SKIPPED-BUYS.md). Read-only, signed-in users only. */
@Controller('lquid/skipped-buys')
@UseGuards(JwtAuthGuard)
export class SkippedBuysController {
  constructor(private readonly svc: SkippedBuysService) {}
  @Get() overview() { return this.svc.overview(); }
}
