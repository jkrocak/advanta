import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LifecycleService } from './lifecycle.service';
import { BenchService } from './bench.service';
import { TierService } from './tiers.service';

/** Strategy lifecycle (docs/strategy-lifecycle.md): tiers, bench ledger, weekly review. Signed-in users only. */
@Controller('lquid/lifecycle')
@UseGuards(JwtAuthGuard)
export class LifecycleController {
  constructor(private readonly svc: LifecycleService, private readonly bench: BenchService, private readonly tiers: TierService) {}
  /** tiers, bench stats and the switch (the Trades page line reads this) */
  @Get() overview() { return this.svc.overview(); }
  /** the review as it would run today (no writes) */
  @Get('preview') preview() { return this.svc.preview(); }
  /** the latest stored weekly report */
  @Get('report') latest() { return this.svc.latest(); }
  /** audit trail of tier changes, newest first */
  @Get('history') history(@Query('limit') limit?: string) { return this.tiers.history(Number(limit) || 50); }
  /** recent bench trades (the background ledger; never shown on the floor) */
  @Get('bench') benchTrades(@Query('limit') limit?: string) { return this.bench.recent(Number(limit) || 100); }
  /** the Friday review: decide, apply (if the switch is on), write docs/strategy-reviews/<date>-lifecycle.md */
  @Post('review') review(@CurrentUser() u: any, @Body() b: { reason?: string }) {
    return this.svc.review({ apply: true, reason: `manual by ${String(u?.email ?? u?.sub ?? 'user')}${b?.reason ? `: ${String(b.reason).slice(0, 200)}` : ''}`, by: String(u?.email ?? u?.sub ?? 'user') });
  }
  /** set a tier by hand (audit-logged), body { family, tier: 'active'|'bench'|'retired', reason } */
  @Post('tier') async tier(@CurrentUser() u: any, @Body() b: { family?: string; tier?: string; reason?: string }) {
    if (!b?.reason || String(b.reason).trim().length < 3) throw new BadRequestException('a reason is required');
    try { return await this.tiers.set(String(b.family), b.tier as any, { reason: String(b.reason).slice(0, 300), by: String(u?.email ?? u?.sub ?? 'user'), kind: 'manual' }); } catch (e) { throw new BadRequestException((e as Error).message); }
  }
  /** auto-apply switch, body { mode: 'on' | 'off' }; off = the weekly review proposes only */
  @Post('mode') async mode(@CurrentUser() u: any, @Body() b: { mode?: string }) {
    try { return await this.svc.setMode(String(b?.mode ?? ''), String(u?.email ?? u?.sub ?? 'user')); } catch (e) { throw new BadRequestException((e as Error).message); }
  }
}
