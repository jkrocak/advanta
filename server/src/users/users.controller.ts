import { Controller, Get, Patch, Body, UseGuards, BadRequestException } from '@nestjs/common';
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
    const b = body?.totalBudgetUsd;
    if (b !== undefined && (typeof b !== 'number' || !Number.isFinite(b) || b < 0 || b > 1e9)) throw new BadRequestException('totalBudgetUsd must be a number from 0 to 1,000,000,000');
    return this.usersService.findById(user.sub).then(u => {
      if (!u) throw new BadRequestException('no such user');
      if (b !== undefined) u.totalBudgetUsd = b;
      return u.save();
    });
  }
}
