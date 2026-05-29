import { Controller, Get, Patch, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async getMe(@CurrentUser() user: any) {
    return this.usersService.findByIdLean(user.sub);
  }

  @Patch('me')
  async updateMe(@CurrentUser() user: any, @Body() body: { totalBudgetUsd?: number }) {
    return this.usersService.findById(user.sub).then(u => {
      if (body.totalBudgetUsd !== undefined) u.totalBudgetUsd = body.totalBudgetUsd;
      return u.save();
    });
  }
}
