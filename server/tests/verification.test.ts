import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { env } from '../src/config/env';
import { User } from '../src/models/User.model';
import { AuthService } from '../src/services/auth.service';
import { EmailService } from '../src/services/email.service';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let newcomer: TestUser;
let repo: { id: string; fullName: string; path: string };

beforeEach(async () => {
  await clearTestDb();
  env.requireEmailVerification = false;
  owner = await createUser();
  newcomer = await createUser();
  await User.updateOne({ _id: owner.id }, { isEmailVerified: true });
  repo = await createRepo(owner, { name: 'project' });
});
afterAll(() => { env.requireEmailVerification = false; });

describe('email never holds up a request', () => {
  it('signs up even when the mail server never answers', async () => {
    const spy = jest.spyOn(EmailService, 'sendVerificationEmail').mockReturnValue(new Promise(() => undefined));
    const started = Date.now();
    const res = await api().post('/api/auth/register').send({ username: 'slowmail', email: 'slowmail@example.test', password: 'Password123' });
    spy.mockRestore();
    expect(res.status).toBe(201);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('answers forgot-password even when the mail server never answers', async () => {
    const spy = jest.spyOn(EmailService, 'sendPasswordResetEmail').mockReturnValue(new Promise(() => undefined));
    const res = await api().post('/api/auth/forgot-password').send({ email: `${owner.username}@example.test` });
    spy.mockRestore();
    expect(res.status).toBe(200);
  });
});

describe('with REQUIRE_EMAIL_VERIFICATION off (the default)', () => {
  it('lets unverified accounts do everything, as before', async () => {
    expect((await api().get('/api/config')).body.data).toMatchObject({ emailVerificationRequired: false });
    expect((await api().post(`${repo.path}/issues`).set(newcomer.auth).send({ title: 'Hi' })).status).toBe(201);
  });
});

describe('with REQUIRE_EMAIL_VERIFICATION on', () => {
  beforeEach(() => { env.requireEmailVerification = true; });

  it('tells the client', async () => {
    expect((await api().get('/api/config')).body.data).toMatchObject({ emailVerificationRequired: true });
  });

  it('blocks creating and changing things until the email is confirmed', async () => {
    const issue = await api().post(`${repo.path}/issues`).set(newcomer.auth).send({ title: 'Spam' });
    expect(issue.status).toBe(403);
    expect(issue.body.errors).toEqual([{ code: 'EMAIL_NOT_VERIFIED' }]);
    expect((await api().post('/api/repositories').set(newcomer.auth).send({ name: 'mine' })).status).toBe(403);
    expect((await api().post(`${repo.path}/star`).set(newcomer.auth)).status).toBe(403);
    expect((await api().put('/api/users/me/profile').set(newcomer.auth).send({ bio: 'buy now' })).status).toBe(403);
    expect((await api().post('/api/orgs').set(newcomer.auth).send({ name: 'spamco' })).status).toBe(403);
  });

  it('still lets them read, sign out, resend the link and manage notifications', async () => {
    expect((await api().get(repo.path).set(newcomer.auth)).status).toBe(200);
    expect((await api().get('/api/auth/me').set(newcomer.auth)).status).toBe(200);
    expect((await api().get('/api/notifications').set(newcomer.auth)).status).toBe(200);
    expect((await api().patch('/api/notifications/read-all').set(newcomer.auth)).status).toBe(200);
    expect((await api().post('/api/auth/resend-verification').set(newcomer.auth)).status).toBe(200);
    expect((await api().post('/api/auth/logout').set(newcomer.auth)).status).toBe(200);
  });

  it('opens up as soon as the email link is used', async () => {
    const token = AuthService.generateEmailToken(newcomer.id);
    await User.updateOne({ _id: newcomer.id }, { emailVerificationToken: token, emailVerificationExpires: new Date(Date.now() + 60_000) });
    expect((await api().get('/api/auth/verify-email').query({ token })).status).toBe(200);
    expect((await api().post(`${repo.path}/issues`).set(newcomer.auth).send({ title: 'Real bug' })).status).toBe(201);
  });

  it('says so when the email could not be sent, instead of claiming it was', async () => {
    const spy = jest.spyOn(EmailService, 'sendVerificationEmail').mockResolvedValue(false);
    const res = await api().post('/api/auth/resend-verification').set(newcomer.auth);
    spy.mockRestore();
    expect(res.status).toBe(502);
    expect(res.body.message).toMatch(/couldn't send/);
  });

  it('never blocks verified accounts or admins', async () => {
    expect((await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'Mine' })).status).toBe(201);
    const admin = await createUser({ role: 'admin' });
    expect((await api().post('/api/repositories').set(admin.auth).send({ name: 'ops' })).status).toBe(201);
  });
});
