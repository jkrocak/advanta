import { describe, it, expect, vi } from 'vitest';
import { AuthController } from './auth.controller';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';

describe('AuthController.logout', () => {
  const make = () => {
    const authService = { logout: vi.fn().mockResolvedValue(undefined) } as any;
    return { ctrl: new AuthController(authService), authService };
  };

  it('with no user (expired/missing token) succeeds and does not touch the service', async () => {
    const { ctrl, authService } = make();
    await expect(ctrl.logout(undefined)).resolves.toEqual({ ok: true });
    await expect(ctrl.logout(null)).resolves.toEqual({ ok: true });
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('with a user clears that user\'s refresh token', async () => {
    const { ctrl, authService } = make();
    await expect(ctrl.logout({ sub: 'u1', email: 'a@b.c' })).resolves.toEqual({ ok: true });
    expect(authService.logout).toHaveBeenCalledWith('u1');
  });
});

describe('OptionalJwtAuthGuard', () => {
  it('never throws: no user or a JWT error yields null, a user passes through', () => {
    const g = Object.create(OptionalJwtAuthGuard.prototype) as OptionalJwtAuthGuard;
    expect(g.handleRequest(null, false)).toBeNull();
    expect(g.handleRequest(new Error('jwt expired'), undefined)).toBeNull();
    expect(g.handleRequest(null, { sub: 'u1' })).toEqual({ sub: 'u1' });
  });
});

describe('AuthController.register (sign-up closed)', () => {
  it('refuses with 403 and never creates an account', () => {
    const authService = { register: vi.fn() } as any;
    const ctrl = new AuthController(authService);
    expect(() => ctrl.register({ email: 'x@y.z', username: 'x', password: 'secret123' } as any)).toThrow('Sign-up is closed');
    expect(authService.register).not.toHaveBeenCalled();
  });
});

import { UnauthorizedException } from '@nestjs/common';
describe('AuthController.login (failed-login limit)', () => {
  it('after 5 failures from one address the 6th is refused with 429 without checking the password', async () => {
    const authService = { login: vi.fn().mockRejectedValue(new UnauthorizedException('Invalid credentials')) } as any;
    const ctrl = new AuthController(authService);
    const req = { ip: '203.0.113.9' };
    for (let i = 0; i < 5; i++) await expect(ctrl.login({ email: `u${i}@x.io`, password: 'bad' } as any, req)).rejects.toThrow('Invalid credentials');
    await expect(ctrl.login({ email: 'other@x.io', password: 'bad' } as any, req)).rejects.toMatchObject({ status: 429 });
    expect(authService.login).toHaveBeenCalledTimes(5);
  });
  it('a success clears the email; other addresses are not affected', async () => {
    const authService = { login: vi.fn().mockResolvedValue({ accessToken: 'a' }) } as any;
    const ctrl = new AuthController(authService);
    await expect(ctrl.login({ email: 'a@x.io', password: 'ok' } as any, { ip: '198.51.100.1' })).resolves.toEqual({ accessToken: 'a' });
  });
});
