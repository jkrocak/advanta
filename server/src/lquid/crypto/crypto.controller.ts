import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CryptoService } from './crypto.service';

/** Crypto view API: the signed-in user's manual holdings only (watch only; no orders or strategies). */
@Controller('lquid/crypto')
@UseGuards(JwtAuthGuard)
export class CryptoController {
  constructor(private readonly svc: CryptoService) {}
  @Get() overview(@CurrentUser() u: any) { return this.svc.overview(String(u.sub)); }
  @Post('holdings') add(@CurrentUser() u: any, @Body() b: any) { return this.svc.add(String(u.sub), b); }
  @Patch('holdings/:id') update(@CurrentUser() u: any, @Param('id') id: string, @Body() b: any) { return this.svc.update(String(u.sub), id, b); }
  @Delete('holdings/:id') remove(@CurrentUser() u: any, @Param('id') id: string) { return this.svc.remove(String(u.sub), id); }
}
