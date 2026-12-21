import { All, Controller, Get, HttpException, Inject, NotFoundException, Param, Req, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { FlowService } from './flow.service';

/**
 * Order Blocks / Flow view API: GET only (sign-in required). Any other method on any /lquid/flow path answers 405 with
 * `Allow: GET`. Read-only: no orders, no signals, no writes.
 */
@Controller('lquid/flow')
export class FlowController {
  constructor(@Inject(FlowService) private readonly svc: FlowService) {}

  @Get('overview')
  @UseGuards(JwtAuthGuard)
  overview() {
    return this.svc.overview();
  }

  @Get('stock/:symbol')
  @UseGuards(JwtAuthGuard)
  async stock(@Param('symbol') symbol: string) {
    const r = await this.svc.stock(String(symbol || '').toUpperCase());
    if (!r) throw new NotFoundException('not a tracked Flow symbol');
    return r;
  }

  @All(['', '*rest'])
  readOnly(@Req() req: any, @Res({ passthrough: true }) res: any) {
    if (req.method === 'GET' || req.method === 'HEAD') throw new NotFoundException();
    res.setHeader('Allow', 'GET');
    throw new HttpException({ statusCode: 405, message: 'The Flow view is read-only (GET only).' }, 405);
  }
}
