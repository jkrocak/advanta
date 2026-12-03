import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { LabService } from './lab.service';

/** LAB: forward tests of known ideas. Record only; nothing here trades or feeds the portfolio. */
@Controller('lquid/lab')
@UseGuards(JwtAuthGuard)
export class LabController {
  constructor(private readonly lab: LabService) {}
  @Get()
  summary() { return this.lab.summary(); }
  /** One-week (or N-day) first-look summary: markdown plus the numbers behind it. */
  @Get('first-look')
  firstLook(@Query('days') days?: string) { return this.lab.firstLook(Math.min(90, Math.max(1, Number(days) || 7))); }
  /** Dry run: fetch live Yahoo data, score pillars, simulate, write nothing. */
  @Post('dry-run')
  dryRun() { return this.lab.pass({ dry: true }); }
}
