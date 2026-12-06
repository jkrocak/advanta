import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { HalvingService } from './halving.service';

/** Bitcoin halving-cycle tracker (WATCH ONLY, record only). Shown in the Market journal. */
@Controller('lquid/halving')
@UseGuards(JwtAuthGuard)
export class HalvingController {
  constructor(private readonly svc: HalvingService) {}
  @Get()
  read() { return this.svc.read(); }
}
