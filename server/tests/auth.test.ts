import { api, connectTestDb, clearTestDb, disconnectTestDb } from './helpers';
import { User } from '../src/models/User.model';

const cookieValue = (res: { headers: Record<string, unknown> }, name: string): string | undefined => {
  const cookies = (res.headers['set-cookie'] as string[] | undefined) ?? [];
  const match = cookies.find((c) => c.startsWith(`${name}=`));
  return match?.split(';')[0].split('=')[1];
};

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

const registration = { username: 'alice', email: 'alice@example.test', password: 'Password123' };

describe('auth', () => {
  it('registers, logs in and returns the user without secrets', async () => {
    const reg = await api().post('/api/auth/register').send(registration);
    expect(reg.status).toBe(201);
    expect(reg.body.data.accessToken).toBeTruthy();
    expect(reg.body.data.user.password).toBeUndefined();
    expect(reg.body.data.user.refreshTokens).toBeUndefined();

    const login = await api().post('/api/auth/login').send({ identifier: 'alice', password: 'Password123' });
    expect(login.status).toBe(200);
    expect(cookieValue(login, 'refreshToken')).toBeTruthy();

    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.username).toBe('alice');
  });

  it('rejects wrong passwords with a generic message', async () => {
    await api().post('/api/auth/register').send(registration);
    const res = await api().post('/api/auth/login').send({ identifier: 'alice', password: 'nope-nope' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid credentials');
  });

  it('stores refresh tokens hashed, not in plaintext', async () => {
    const reg = await api().post('/api/auth/register').send(registration);
    const token = cookieValue(reg, 'refreshToken')!;
    const user = await User.findOne({ username: 'alice' }).select('+refreshTokens');
    expect(user!.refreshTokens).toHaveLength(1);
    expect(user!.refreshTokens[0]).not.toBe(token);
    expect(user!.refreshTokens[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rotates refresh tokens and revokes every session when an old one is replayed', async () => {
    const reg = await api().post('/api/auth/register').send(registration);
    const first = cookieValue(reg, 'refreshToken')!;

    const rotated = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${first}`);
    expect(rotated.status).toBe(200);
    const second = cookieValue(rotated, 'refreshToken')!;
    expect(second).not.toBe(first);

    // Within the grace window (another tab refreshed first) a replay fails but nothing is revoked.
    const graceReplay = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${first}`);
    expect(graceReplay.status).toBe(401);
    const stillValid = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${second}`);
    expect(stillValid.status).toBe(200);
    const third = cookieValue(stillValid, 'refreshToken')!;

    // Later, replaying a consumed token is treated as theft and kills every session.
    await User.updateOne({ username: 'alice' }, { $set: { 'recentlyRotated.$[].at': new Date(0) } });
    const replay = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${first}`);
    expect(replay.status).toBe(401);
    const afterReplay = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${third}`);
    expect(afterReplay.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const reg = await api().post('/api/auth/register').send(registration);
    const token = cookieValue(reg, 'refreshToken')!;
    await api().post('/api/auth/logout').set('Authorization', `Bearer ${reg.body.data.accessToken}`).set('Cookie', `refreshToken=${token}`);
    const res = await api().post('/api/auth/refresh').set('Cookie', `refreshToken=${token}`);
    expect(res.status).toBe(401);
  });

  it('caps stored sessions at 10', async () => {
    await api().post('/api/auth/register').send(registration);
    for (let i = 0; i < 12; i++) {
      await api().post('/api/auth/login').send({ identifier: 'alice', password: 'Password123' });
    }
    const user = await User.findOne({ username: 'alice' }).select('+refreshTokens');
    expect(user!.refreshTokens.length).toBe(10);
  });

  it('rejects banned users and invalid tokens on protected routes', async () => {
    const reg = await api().post('/api/auth/register').send(registration);
    const bad = await api().get('/api/auth/me').set('Authorization', 'Bearer not-a-token');
    expect(bad.status).toBe(401);
    expect(bad.body.stack).toBeUndefined();

    await User.updateOne({ username: 'alice' }, { isBanned: true });
    const banned = await api().get('/api/auth/me').set('Authorization', `Bearer ${reg.body.data.accessToken}`);
    expect(banned.status).toBe(403);
  });
});
