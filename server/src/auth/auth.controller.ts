import { Controller, Post, Body, UseGuards, HttpCode, ForbiddenException, HttpException, HttpStatus, Req, UnauthorizedException } from '@nestjs/common';
import { LoginLimiter } from './login-limiter';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  /** failed-login limiter: 5 failures per 15 minutes per client address and per email (login-limiter.ts) */
  readonly limiter = new LoginLimiter();
  constructor(private readonly authService: AuthService) {}

  // Sign-up is closed (Dec 13, 2026): the site gate in front of lquid.ai was removed, so the app login is the only
  // door. Accounts are made by the owner; to reopen, restore the call to authService.register here.
  @Public()
  @Post('register')
  register(@Body() _dto: RegisterDto) {
    throw new ForbiddenException('Sign-up is closed');
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req?: any) {
    const keys = [`ip:${req?.ip ?? 'unknown'}`, `email:${String(dto.email ?? '').toLowerCase()}`];
    const wait = this.limiter.retryAfter(keys);
    if (wait > 0) throw new HttpException(`Too many sign-in attempts. Try again in ${Math.ceil(wait / 60_000)} minute${wait > 60_000 ? 's' : ''}.`, HttpStatus.TOO_MANY_REQUESTS);
    try {
      const out = await this.authService.login(dto);
      this.limiter.succeed(keys.slice(1));
      return out;
    } catch (e) {
      if (e instanceof UnauthorizedException) this.limiter.fail(keys);
      throw e;
    }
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
