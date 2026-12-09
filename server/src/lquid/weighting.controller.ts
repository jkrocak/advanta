import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { WeightingService } from './weighting.service';

/** Strategy and sector weights (docs/strategy-weighting.md). Signed-in users only. */
@Controller('lquid/weights')
@UseGuards(JwtAuthGuard)
export class WeightingController {
  constructor(private readonly svc: WeightingService) {}
  @Get() overview() { return this.svc.overview(); }
  @Get('history') history(@Query('limit') limit?: string) { return this.svc.history(Number(limit) || 12); }
  /** the weekly review: recompute now from closed forward paper trades and store the table (append-only) */
  @Post('recompute') recompute(@CurrentUser() u: any, @Body() b: { reason?: string }) {
    return this.svc.recompute(`manual by ${String(u?.email ?? u?.sub ?? 'user')}${b?.reason ? `: ${String(b.reason).slice(0, 200)}` : ''}`);
  }
  /** kill switch, body { mode: 'on' | 'off', part?: 'all' | 'selection' }; off = every multiplier 1.0 and no selection shift ('selection' turns only the entry-selection tilt off) */
  @Post('mode') async mode(@CurrentUser() u: any, @Body() b: { mode?: string; part?: string }) {
    try { return await this.svc.setMode(String(b?.mode ?? ''), String(u?.email ?? u?.sub ?? 'user'), String(b?.part ?? 'all')); } catch (e) { throw new BadRequestException((e as Error).message); }
  }
}
