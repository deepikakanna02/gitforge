import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { User } from '../src/models/User.model';
import { Repository } from '../src/models/Repository.model';
import { Star } from '../src/models/Social.model';
import { Avatar } from '../src/models/Avatar.model';
import sharp from 'sharp';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
beforeEach(clearTestDb);

const makeDemo = async (): Promise<TestUser> => {
  const demo = await createUser({ username: 'demo' });
  await User.updateOne({ _id: demo.id }, { $set: { isDemo: true } });
  return demo;
};

describe('demo sign-in', () => {
  it('is offered only when the demo account exists', async () => {
    expect((await api().get('/api/config')).body.data.demoAvailable).toBe(false);
    expect((await api().post('/api/auth/demo')).status).toBe(404);

    await makeDemo();
    expect((await api().get('/api/config')).body.data.demoAvailable).toBe(true);
  });

  it('never signs in to a real account that happens to be called "demo"', async () => {
    await createUser({ username: 'demo' });
    expect((await api().get('/api/config')).body.data.demoAvailable).toBe(false);
    expect((await api().post('/api/auth/demo')).status).toBe(404);
  });

  it('signs in without a password, for this browser session only', async () => {
    await makeDemo();
    const res = await api().post('/api/auth/demo');
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ username: 'demo', isDemo: true });
    expect(res.body.data.user.password).toBeUndefined();

    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.body.data.user.username).toBe('demo');

    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('refreshToken='));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).not.toMatch(/Max-Age|Expires/i); // ends with the browser
  });

  it("refuses when the demo account is banned", async () => {
    const demo = await makeDemo();
    await User.updateOne({ _id: demo.id }, { $set: { isBanned: true } });
    expect((await api().post('/api/auth/demo')).status).toBe(403);
  });
});

describe('what the demo account may do', () => {
  let demo: TestUser;
  let repo: { id: string; fullName: string; path: string };

  beforeEach(async () => {
    demo = await makeDemo();
    repo = await createRepo(demo, { name: 'sample' });
  });

  it("can't change who it is or remove what the next visitor expects", async () => {
    const blocked = [
      api().post('/api/auth/change-password').set(demo.auth).send({ currentPassword: 'Password123', newPassword: 'Another123', confirmPassword: 'Another123' }),
      api().put('/api/users/me/profile').set(demo.auth).send({ displayName: 'Hacked' }),
      api().patch(`${repo.path}/settings`).set(demo.auth).send({ description: 'changed' }),
      api().post(`${repo.path}/transfer`).set(demo.auth).send({ newOwner: 'someone' }),
      api().delete(repo.path).set(demo.auth),
      api().put(`${repo.path}/collaborators`).set(demo.auth).send({ username: 'someone', permission: 'write' }),
      api().post('/api/orgs').set(demo.auth).send({ name: 'demo-made-org' }),
    ];
    for (const res of await Promise.all(blocked)) {
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/demo account can't/);
    }
    expect(await Repository.exists({ _id: repo.id })).toBeTruthy();
    expect((await User.findById(demo.id).lean())!.displayName).toBe('demo');
  });

  it('can still use the app: open issues, create repositories, star', async () => {
    const issue = await api().post(`${repo.path}/issues`).set(demo.auth).send({ title: 'Trying the demo' });
    expect(issue.status).toBe(201);
    const created = await api().post('/api/repositories').set(demo.auth).send({ name: 'my-test' });
    expect(created.status).toBe(201);
    expect((await api().post(`${repo.path}/star`).set(demo.auth)).status).toBe(200);
  });

  it("doesn't restrict anyone else", async () => {
    const owner = await createUser();
    const own = await createRepo(owner, { name: 'mine' });
    expect((await api().patch(`${own.path}/settings`).set(owner.auth).send({ description: 'changed' })).status).toBe(200);
    expect((await api().delete(own.path).set(owner.auth)).status).toBe(200);
  });
});

describe('deleting an account', () => {
  it('removes its repositories and stars, and corrects star counts', async () => {
    const admin = await createUser({ role: 'admin' });
    const gone = await createUser();
    const other = await createUser();
    await createRepo(gone, { name: 'theirs' });
    const kept = await createRepo(other, { name: 'kept' });
    await api().post(`${kept.path}/star`).set(gone.auth);
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#a53' } }).png().toBuffer();
    await api().post('/api/users/me/avatar').set(gone.auth).attach('avatar', png, 'me.png');
    expect(await Avatar.countDocuments()).toBe(1);
    expect((await Repository.findById(kept.id).lean())!.starsCount).toBe(1);

    expect((await api().delete(`/api/admin/users/${gone.id}`).set(admin.auth)).status).toBe(200);
    expect(await User.exists({ _id: gone.id })).toBeNull();
    expect(await Repository.countDocuments({ owner: gone.id })).toBe(0);
    expect(await Star.countDocuments({ user: gone.id })).toBe(0);
    expect(await Avatar.countDocuments()).toBe(0);
    expect((await Repository.findById(kept.id).lean())!.starsCount).toBe(0);
    expect((await api().delete(`/api/admin/users/${gone.id}`).set(admin.auth)).status).toBe(404);
  });
});
