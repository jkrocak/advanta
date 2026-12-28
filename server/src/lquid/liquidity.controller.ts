import { BadRequestException, Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LiquidityService } from './liquidity.service';

/** LQ-18 liquidity reading: read-only review and the off / shadow switch (docs/LIQUIDITY-CHECK.md). Signed-in users only. */
@Controller('lquid/liquidity')
@UseGuards(JwtAuthGuard)
export class LiquidityController {
  constructor(private readonly svc: LiquidityService) {}
  @Get() overview() { return this.svc.review(); }
  /** body: { mode: 'shadow' | 'off' } */
  @Post('mode') async mode(@CurrentUser() u: any, @Body() b: { mode?: string }) {
    try { return await this.svc.setMode(String(b?.mode ?? ''), String(u?.email ?? u?.sub ?? 'user')); } catch (e) { throw new BadRequestException((e as Error).message); }
  }
}
