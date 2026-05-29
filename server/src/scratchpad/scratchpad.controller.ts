import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ScratchpadService } from './scratchpad.service';

@Controller('scratchpad')
@UseGuards(JwtAuthGuard)
export class ScratchpadController {
  constructor(private readonly scratchpadService: ScratchpadService) {}

  @Get('thesis/:thesisId') findByThesis(@Param('thesisId') thesisId: string) {
    return this.scratchpadService.findByThesis(thesisId);
  }

  @Post() create(@CurrentUser() user: any, @Body() body: any) {
    return this.scratchpadService.create({ ...body, userId: user.sub });
  }

  @Patch(':id') update(@Param('id') id: string, @Body() body: any) {
    return this.scratchpadService.update(id, body);
  }

  @Delete(':id') delete(@Param('id') id: string) {
    return this.scratchpadService.delete(id);
  }
}
