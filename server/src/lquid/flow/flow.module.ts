import { Module } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { FlowController } from './flow.controller';
import { FlowService } from './flow.service';
import { FLOW_DB, FLOW_FEED, mongoFlowDb, YahooFlowFeed } from './flow.io';

/**
 * Order Blocks / Flow (read-only watch-and-learn view, docs/FLOW-VIEW.md). Its own module: no models registered, no job
 * types, no scheduler, nothing from the paper engine or the strategies. Off switch: LQUID_FLOW=off.
 */
@Module({
  controllers: [FlowController],
  providers: [
    { provide: FLOW_DB, useFactory: (c: Connection) => mongoFlowDb(c), inject: [getConnectionToken()] },
    { provide: FLOW_FEED, useClass: YahooFlowFeed },
    FlowService,
  ],
})
export class FlowModule {}
