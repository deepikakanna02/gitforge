import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { User } from '../src/models/User.model';
import { Avatar } from '../src/models/Avatar.model';

beforeAll(connectTestDb);
afterAll(async () => {
  fs.rmSync(path.resolve(process.cwd(), 'uploads-test'), { recursive: true, force: true });
  await disconnectTestDb();
});

let alice: TestUser;
let bob: TestUser;

beforeEach(async () => {
  await clearTestDb();
  alice = await createUser({ username: 'alice' });
  bob = await createUser({ username: 'bob' });
});

describe('search (was: raw user input inside $regex)', () => {
  it('treats regex metacharacters literally and does not error', async () => {
    for (const q of ['(a+)+$', '[', '.*', '\\']) {
      const res = await api().get('/api/search').query({ q: `${q}xx`, type: 'all' });
      expect([q, res.status]).toEqual([q, 200]);
    }
    const auto = await api().get('/api/search/autocomplete').query({ q: '(' });
    expect(auto.status).toBe(200);
  });

  it('never returns email addresses for users', async () => {
    const res = await api().get('/api/search').query({ q: 'alice', type: 'users' });
    expect(res.body.data.results[0].username).toBe('alice');
    expect(res.body.data.results[0].email).toBeUndefined();
    const auto = await api().get('/api/search/autocomplete').query({ q: 'ali' });
    expect(auto.body.data.suggestions.find((s: { type: string }) => s.type === 'user').email).toBeUndefined();
    const followers = await api().get('/api/users/alice/followers');
    expect(followers.status).toBe(200);
  });

  it('hides private issues and counts them out of totals', async () => {
    const priv = await createRepo(alice, { name: 'secret', isPrivate: true });
    const pub = await createRepo(alice, { name: 'open' });
    await api().post(`${priv.path}/issues`).set(alice.auth).send({ title: 'needle private' });
    await api().post(`${pub.path}/issues`).set(alice.auth).send({ title: 'needle public' });

    const anon = await api().get('/api/search').query({ q: 'needle', type: 'issues' });
    expect(anon.body.data.results.map((i: { title: string }) => i.title)).toEqual(['needle public']);
    expect(anon.body.meta.total).toBe(1);

    const own = await api().get('/api/search').query({ q: 'needle', type: 'issues' }).set(alice.auth);
    expect(own.body.meta.total).toBe(2);
  });
});

describe('profiles', () => {
  it('starred list does not leak private repositories', async () => {
    const priv = await createRepo(alice, { name: 'secret', isPrivate: true });
    await api().post(`${priv.path}/star`).set(alice.auth);
    const asBob = await api().get('/api/users/alice/starred').set(bob.auth);
    expect(asBob.body.data.repositories).toHaveLength(0);
    const asAlice = await api().get('/api/users/alice/starred').set(alice.auth);
    expect(asAlice.body.data.repositories).toHaveLength(1);
  });

  it('computes contributions from activity (was: always empty)', async () => {
    const repo = await createRepo(alice, { name: 'work' });
    await api().post(`${repo.path}/issues`).set(alice.auth).send({ title: 'x' });
    const res = await api().get('/api/users/alice/contributions');
    const total = res.body.data.contributions.reduce((s: number, d: { count: number }) => s + d.count, 0);
    expect(total).toBe(2); // initial commit + issue
  });

  it('validates profile fields and ignores protected ones', async () => {
    expect((await api().put('/api/users/me/profile').set(alice.auth).send({ website: 'not a url' })).status).toBe(422);
    expect((await api().put('/api/users/me/profile').set(alice.auth).send({ role: 'admin' })).status).toBe(422);
    const ok = await api().put('/api/users/me/profile').set(alice.auth).send({ bio: 'hi' });
    expect(ok.status).toBe(200);
  });

  it('only lets users pin their own repositories', async () => {
    const bobsRepo = await createRepo(bob, { name: 'bobs' });
    const res = await api().post('/api/users/me/pin').set(alice.auth).send({ repoId: bobsRepo.id });
    expect(res.status).toBe(404);
  });
});

describe('avatar upload (was: trusted client filename and mimetype)', () => {
  it('rejects non-images even when labelled as images', async () => {
    const res = await api()
      .post('/api/users/me/avatar')
      .set(alice.auth)
      .attach('avatar', Buffer.from('<html><script>alert(1)</script></html>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
  });

  it('re-encodes real images to webp with a server-chosen name', async () => {
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#7a5' } }).png().toBuffer();
    const res = await api().post('/api/users/me/avatar').set(alice.auth).attach('avatar', png, { filename: 'me.html', contentType: 'text/html' });
    expect(res.status).toBe(200);
    expect(res.body.data.avatarUrl).toMatch(/^\/uploads\/avatars\/[0-9a-f-]+\.webp$/);
    const user = await User.findById(alice.id);
    expect(user!.avatar).toBe(res.body.data.avatarUrl);

    const served = await api().get(res.body.data.avatarUrl);
    expect(served.status).toBe(200);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['content-type']).toBe('image/webp');
  });

  it('keeps pictures in the database, so they survive a wiped disk', async () => {
    const png = () => sharp({ create: { width: 300, height: 300, channels: 3, background: '#357' } }).png().toBuffer();
    const first = (await api().post('/api/users/me/avatar').set(alice.auth).attach('avatar', await png(), 'a.png')).body.data.avatarUrl;
    expect(await Avatar.countDocuments()).toBe(1);
    expect(fs.existsSync(path.join(process.cwd(), process.env.UPLOAD_DIR!, 'avatars', path.basename(first)))).toBe(false);

    const served = await api().get(first);
    expect(served.status).toBe(200);
    expect(served.headers['cache-control']).toContain('immutable');
    expect((await sharp(served.body).metadata()).width).toBe(460);

    // A new picture replaces the old one, which is deleted.
    const second = (await api().post('/api/users/me/avatar').set(alice.auth).attach('avatar', await png(), 'b.png')).body.data.avatarUrl;
    expect(second).not.toBe(first);
    expect(await Avatar.countDocuments()).toBe(1);
    expect((await api().get(first)).status).toBe(404);
  });

  it('forgets pictures that no longer exist, so the account shows its monogram', async () => {
    const lost = '/uploads/avatars/0b9a3c1e-1111-4222-8333-444455556666.webp';
    await User.updateOne({ _id: alice.id }, { $set: { avatar: lost } });
    expect((await api().get(lost)).status).toBe(404);
    expect((await User.findById(alice.id).lean())!.avatar).toBe('');
    expect((await api().get('/uploads/avatars/..%2F..%2Fpackage.json')).status).toBe(404);
  });
});

describe('admin safety', () => {
  it('admins cannot ban or demote themselves', async () => {
    const admin = await createUser({ username: 'root', role: 'admin' });
    expect((await api().patch(`/api/admin/users/${admin.id}/ban`).set(admin.auth).send({ reason: 'x' })).status).toBe(400);
    expect((await api().patch(`/api/admin/users/${admin.id}/role`).set(admin.auth).send({ role: 'user' })).status).toBe(400);
    expect((await api().get('/api/admin/users').set(alice.auth)).status).toBe(403);
  });
});

describe('errors', () => {
  it('returns 400 for malformed JSON and never includes stack traces', async () => {
    const res = await api().post('/api/repositories').set(alice.auth).set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.stack).toBeUndefined();
  });

  it('returns 400 for invalid ids', async () => {
    const res = await api().patch('/api/notifications/not-an-id/read').set(alice.auth);
    expect(res.status).toBe(400);
  });
});

describe('CORS', () => {
  it('rejects unknown origins with 403 instead of a 500', async () => {
    const res = await api().get('/api/health').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });
});
