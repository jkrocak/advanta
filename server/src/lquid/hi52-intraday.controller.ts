import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Hi52IntradayService } from './hi52-intraday.service';

/** HI52 intraday switch and its shadow log (docs/HI52-INTRADAY-SPEC.md). Signed-in users only. */
@Controller('lquid/hi52-intraday')
@UseGuards(JwtAuthGuard)
export class Hi52IntradayController {
  constructor(private readonly svc: Hi52IntradayService) {}
  @Get() async overview(@Query('limit') limit?: string) {
    return { ...(await this.svc.mode()), shadowRows: await this.svc.shadowCount(), rows: await this.svc.recent(Number(limit) || 100) };
  }
  /** body { mode: 'off' | 'shadow', reason } ('live' is refused until the live path exists); logged with who and why */
  @Post('mode') async mode(@CurrentUser() u: any, @Body() b: { mode?: string; reason?: string }) {
    try { return await this.svc.setMode(String(b?.mode ?? ''), String(u?.email ?? u?.sub ?? 'user'), String(b?.reason ?? '')); } catch (e) { if (e instanceof BadRequestException) throw e; throw new BadRequestException((e as Error).message); }
  }
}
