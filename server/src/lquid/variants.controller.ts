import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { VariantsService } from './variants.service';

/** Strategy variants roll-up (docs/STRATEGY-VARIANTS.md). Read-only, signed-in users only. */
@Controller('lquid/variants')
@UseGuards(JwtAuthGuard)
export class VariantsController {
  constructor(private readonly svc: VariantsService) {}
  @Get() overview() { return this.svc.overview(); }
}
