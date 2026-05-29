import { Controller, Get, Post, Delete, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AlertsService } from './alerts.service';

@Controller('alerts')
@UseGuards(JwtAuthGuard)
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get() findAll(@CurrentUser() user: any) { return this.alertsService.findByUser(user.sub); }
  @Post() create(@CurrentUser() user: any, @Body() body: any) { return this.alertsService.create(user.sub, body); }
  @Delete(':id') delete(@Param('id') id: string, @CurrentUser() user: any) { return this.alertsService.delete(id, user.sub); }
  @Patch(':id/reset') reset(@Param('id') id: string) { return this.alertsService.reset(id); }
}
