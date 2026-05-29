import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { GlobalMemoryService } from './global-memory.service';

@Controller('global-memory')
@UseGuards(JwtAuthGuard)
export class GlobalMemoryController {
  constructor(private readonly service: GlobalMemoryService) {}

  @Get() findAll(@CurrentUser() user: any) { return this.service.findByUser(user.sub); }
  @Post() create(@CurrentUser() user: any, @Body() body: any) { return this.service.create(user.sub, body); }
  @Patch(':id') update(@Param('id') id: string, @CurrentUser() user: any, @Body() body: any) { return this.service.update(id, user.sub, body); }
  @Delete(':id') delete(@Param('id') id: string, @CurrentUser() user: any) { return this.service.delete(id, user.sub); }
}
