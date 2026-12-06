import { BadRequestException, Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SkepticService } from './skeptic.service';

/** Skeptic log and kill switch (docs/SKEPTIC.md). Signed-in users only. */
@Controller('lquid/skeptic')
@UseGuards(JwtAuthGuard)
export class SkepticController {
  constructor(private readonly svc: SkepticService) {}
  @Get() overview() { return this.svc.overview(); }
  /** preview verdicts for the orders still waiting (computed on read, nothing written) */
  @Get('preview') preview() { return this.svc.previewPending(); }
  /** body: { mode: 'enforce' | 'shadow' | 'off' } */
  @Post('mode') async mode(@CurrentUser() u: any, @Body() b: { mode?: string }) {
    try { return await this.svc.setMode(String(b?.mode ?? ''), String(u?.email ?? u?.sub ?? 'user')); } catch (e) { throw new BadRequestException((e as Error).message); }
  }
}
