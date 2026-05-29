import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaperTradingService } from './paper-trading.service';

@Controller('paper')
@UseGuards(JwtAuthGuard)
export class PaperTradingController {
  constructor(private readonly paperTradingService: PaperTradingService) {}

  @Get('account') getAccount(@CurrentUser() user: any) {
    return this.paperTradingService.getAccount(user.sub);
  }

  @Post('buy') buy(@CurrentUser() user: any, @Body() body: any) {
    return this.paperTradingService.buy(user.sub, body);
  }

  @Post('sell') sell(@CurrentUser() user: any, @Body() body: any) {
    return this.paperTradingService.sell(user.sub, body);
  }

  @Get('trades') getTrades(@CurrentUser() user: any, @Query('thesisId') thesisId?: string) {
    return this.paperTradingService.getTrades(user.sub, thesisId);
  }
}
