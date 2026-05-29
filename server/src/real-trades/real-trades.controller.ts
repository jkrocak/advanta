import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RealTradesService } from './real-trades.service';

@Controller('real-trades')
@UseGuards(JwtAuthGuard)
export class RealTradesController {
  constructor(private readonly realTradesService: RealTradesService) {}

  @Get() findAll(@CurrentUser() user: any, @Query('thesisId') thesisId?: string) {
    return this.realTradesService.findByUser(user.sub, thesisId);
  }

  @Post() create(@CurrentUser() user: any, @Body() body: any) {
    return this.realTradesService.create(user.sub, body);
  }

  @Delete(':id') delete(@Param('id') id: string, @CurrentUser() user: any) {
    return this.realTradesService.delete(id, user.sub);
  }
}
