import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ThesisService } from './thesis.service';
import { CreateThesisDto } from './dto/create-thesis.dto';
import { UpdateThesisDto } from './dto/update-thesis.dto';
import { TransitionStateDto } from './dto/transition-state.dto';

@Controller('thesis')
@UseGuards(JwtAuthGuard)
export class ThesisController {
  constructor(private readonly thesisService: ThesisService) {}

  @Get() findAll(@CurrentUser() user: any, @Query('state') state?: string) {
    return this.thesisService.findByUser(user.sub, state);
  }

  @Post() create(@CurrentUser() user: any, @Body() dto: CreateThesisDto) {
    return this.thesisService.create(user.sub, dto);
  }

  @Get(':id') findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.thesisService.findOne(id, user.sub);
  }

  @Patch(':id') update(@Param('id') id: string, @CurrentUser() user: any, @Body() dto: UpdateThesisDto) {
    return this.thesisService.update(id, user.sub, dto);
  }

  @Post(':id/transition') transition(@Param('id') id: string, @CurrentUser() user: any, @Body() dto: TransitionStateDto) {
    return this.thesisService.transitionState(id, user.sub, dto.newState as any, dto.reason);
  }

  @Delete(':id') remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.thesisService.delete(id, user.sub);
  }
}
