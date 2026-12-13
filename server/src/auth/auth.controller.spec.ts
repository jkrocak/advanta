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
