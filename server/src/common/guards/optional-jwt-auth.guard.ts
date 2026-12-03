import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Runs the JWT strategy but never rejects the request: a valid token sets
 * request.user, a missing, expired or invalid token leaves it null.
 * Used where the route must work with or without a session (logout).
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = any>(_err: any, user: any): TUser {
    return (user || null) as TUser;
  }
}
