import { Controller, Get, Post, Delete, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OverlaysService } from './overlays.service';

@Controller('overlays')
@UseGuards(JwtAuthGuard)
export class OverlaysController {
  constructor(private readonly overlaysService: OverlaysService) {}

  @Get('thesis/:thesisId') findByThesis(@Param('thesisId') thesisId: string) {
    return this.overlaysService.findByThesis(thesisId);
  }

  @Post() create(@Body() body: any) {
    return this.overlaysService.create(body);
  }

  @Patch(':id/toggle') toggle(@Param('id') id: string) {
    return this.overlaysService.toggle(id);
  }

  @Delete(':id') delete(@Param('id') id: string) {
    return this.overlaysService.delete(id);
  }
}
