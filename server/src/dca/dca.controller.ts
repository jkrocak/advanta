import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DcaService } from './dca.service';

@Controller('dca')
@UseGuards(JwtAuthGuard)
export class DcaController {
  constructor(private readonly dcaService: DcaService) {}

  @Post() create(@CurrentUser() user: any, @Body() body: any) {
    return this.dcaService.createPlan(user.sub, body);
  }

  @Get('thesis/:thesisId') findByThesis(@Param('thesisId') thesisId: string) {
    return this.dcaService.findByThesis(thesisId);
  }

  @Patch(':id/mark-executed') markExecuted(@Param('id') id: string, @Body() body: { scheduleIndex: number; amountUsd: number }) {
    return this.dcaService.markExecuted(id, body.scheduleIndex, body.amountUsd);
  }

  @Patch(':id/adapt')
  adaptPlan(@Param('id') id: string, @Body() body: { currentPrice: number }) {
    return this.dcaService.adaptPlan(id, body.currentPrice);
  }
}
