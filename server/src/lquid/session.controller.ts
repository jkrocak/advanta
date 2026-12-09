import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { SessionService } from './session.service';

/** session_model@1.0.0: read-only log of each day's read (Asia range, London sweep, trigger) and what the paper rule did. */
@Controller('lquid/session')
@UseGuards(JwtAuthGuard)
export class SessionController {
  constructor(private readonly session: SessionService) {}
  @Get()
  summary(@Query('days') days?: string) { return this.session.summary(Math.min(120, Math.max(1, Number(days) || 30))); }
}
