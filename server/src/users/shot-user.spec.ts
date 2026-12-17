import { formatShotFile, makeShotPassword, parseShotFile, upsertShotUser, SHOT_EMAIL, UsersLike } from './shot-user';

function fakeUsers(existing: any) {
  const calls: { update?: any[]; insert?: any } = {};
  const users: UsersLike = {
    findOne: async () => existing,
    updateOne: async (f, u) => { calls.update = [f, u]; },
    insertOne: async (d) => { calls.insert = d; },
  };
  return { users, calls };
}

describe('shot-user', () => {
  it('makes long, different passwords', () => {
    const a = makeShotPassword(), b = makeShotPassword();
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(a).not.toBe(b);
  });

  it('round-trips the login file and reads export and quotes', () => {
    expect(parseShotFile(formatShotFile('a@b.co', 'p=w'))).toEqual({ email: 'a@b.co', password: 'p=w' });
    expect(parseShotFile('export LQ_EMAIL="x@y.co"\n# c\nLQ_PW=\'z\'\n')).toEqual({ email: 'x@y.co', password: 'z' });
    expect(parseShotFile('nothing here')).toEqual({ email: undefined, password: undefined });
  });

  it('creates an ordinary user with the marker when none exists', async () => {
    const { users, calls } = fakeUsers(null);
    expect(await upsertShotUser(users, 'h')).toBe('created');
    expect(calls.insert).toMatchObject({ email: SHOT_EMAIL, passwordHash: 'h', shotBot: true });
    expect(calls.update).toBeUndefined();
  });

  it('resets only the marked test user', async () => {
    const { users, calls } = fakeUsers({ shotBot: true });
    expect(await upsertShotUser(users, 'h2')).toBe('reset');
    expect(calls.update![0]).toEqual({ email: SHOT_EMAIL, shotBot: true });
    expect(calls.update![1].$set.passwordHash).toBe('h2');
    expect(calls.insert).toBeUndefined();
  });

  it('refuses to touch a real account with the same email', async () => {
    const { users, calls } = fakeUsers({ email: SHOT_EMAIL });
    await expect(upsertShotUser(users, 'h')).rejects.toThrow(/real account/);
    expect(calls.update).toBeUndefined();
    expect(calls.insert).toBeUndefined();
  });
});
