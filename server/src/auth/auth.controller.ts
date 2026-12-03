import { Controller, Post, Body, UseGuards, HttpCode } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() body: { refreshToken: string; userId: string }) {
    return this.authService.refresh(body.userId, body.refreshToken);
  }

  // Idempotent: never 500s or 401s. With a valid session the stored refresh
  // token is cleared; with none (expired/missing token) there is nothing to
  // clear server-side and the client ends its session locally.
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @HttpCode(200)
  @Post('logout')
  async logout(@CurrentUser() user: any) {
    if (user?.sub) await this.authService.logout(user.sub);
    return { ok: true };
  }
}
