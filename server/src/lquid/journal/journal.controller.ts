import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { JournalService } from './journal.service';

/** Market journal (record only; docs/market-journal/README.md). */
@Controller('lquid/journal')
@UseGuards(JwtAuthGuard)
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  /** Timeline newest first (`limit`, `before`), extremes with dates, trend series. */
  @Get()
  list(@Query('limit') limit?: string, @Query('before') before?: string) {
    return this.journal.read(Math.min(400, Math.max(1, Number(limit) || 60)), before);
  }

  /** One day in full, with its narrative (docs/market-journal/YYYY-MM-DD.md) rendered as safe HTML. */
  @Get(':date')
  async day(@Param('date') date: string) {
    const d = await this.journal.day(date);
    if (!d) throw new NotFoundException('no journal entry for that date');
    return d;
  }
}
