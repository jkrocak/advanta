import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ChatService } from './chat.service';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('thesis/:thesisId/messages')
  getHistory(@Param('thesisId') thesisId: string) {
    return this.chatService.getHistory(thesisId);
  }
}
