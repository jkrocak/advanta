import { Logger } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { LquidModule } from './lquid/lquid.module';
import { FlowModule } from './lquid/flow/flow.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI'),
        // Dec 21 (diagnostics only): log every database command slower than 500 ms (collection, command, ms; never the
        // query values), to find what made the API slow since Dec 21. Remove once found.
        monitorCommands: true,
        connectionFactory: (conn: any) => {
          const slow = new Map<number, { name: string; coll: string; at: number }>()
          const c = conn.getClient?.()
          c?.on('commandStarted', (e: any) => { const coll = e.command?.[e.commandName]; slow.set(e.requestId, { name: e.commandName, coll: typeof coll === 'string' ? coll : '', at: Date.now() }) })
          const done = (e: any, ok: boolean) => { const s = slow.get(e.requestId); slow.delete(e.requestId); const ms = e.duration ?? (s ? Date.now() - s.at : 0); if (ms > 500 && s) new Logger('SlowDb').warn(`${s.name} ${s.coll} ${Math.round(ms)} ms${ok ? '' : ' FAILED'}`) }
          c?.on('commandSucceeded', (e: any) => done(e, true))
          c?.on('commandFailed', (e: any) => done(e, false))
          return conn
        },
      }),
      inject: [ConfigService],
    }),
    AuthModule,
    UsersModule,
    LquidModule,
    FlowModule, // read-only Order Blocks / Flow view (GET only, no writes, no jobs)
  ],
})
export class AppModule {}
