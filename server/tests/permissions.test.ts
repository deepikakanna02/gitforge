import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, addCollaborator, TestUser } from './helpers';
import { Repository } from '../src/models/Repository.model';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

type Actor = 'anon' | 'stranger' | 'reader' | 'triager' | 'writer' | 'owner';

let users: Record<Exclude<Actor, 'anon'>, TestUser>;
let pub: { id: string; fullName: string; path: string };
let priv: { id: string; fullName: string; path: string };

const as = (actor: Actor, req: ReturnType<ReturnType<typeof api>['get']>) =>
  actor === 'anon' ? req : req.set(users[actor].auth);

beforeEach(async () => {
  await clearTestDb();
  users = {
    owner: await createUser({ username: 'owner' }),
    stranger: await createUser({ username: 'stranger' }),
    reader: await createUser({ username: 'reader' }),
    triager: await createUser({ username: 'triager' }),
    writer: await createUser({ username: 'writer' }),
  };
  pub = await createRepo(users.owner, { name: 'public-repo' });
  priv = await createRepo(users.owner, { name: 'private-repo', isPrivate: true });
  for (const repo of [pub, priv]) {
    await addCollaborator(repo.id, users.reader, 'read');
    await addCollaborator(repo.id, users.triager, 'triage');
    await addCollaborator(repo.id, users.writer, 'write');
  }
});

describe('read access', () => {
  it.each<[Actor, number]>([
    ['anon', 200],
    ['stranger', 200],
    ['owner', 200],
  ])('public repo: %s can view repo, files, issues, PRs, labels (%i)', async (actor, status) => {
    for (const suffix of ['', '/files', '/commits', '/issues', '/pulls', '/issues/labels', '/issues/milestones']) {
      const res = await as(actor, api().get(`${pub.path}${suffix}`));
      expect([suffix, res.status]).toEqual([suffix, status]);
    }
  });

  it.each<[Actor, number]>([
    ['anon', 404],
    ['stranger', 404],
    ['reader', 200],
    ['owner', 200],
  ])('private repo: %s gets %i (private repos do not reveal they exist)', async (actor, status) => {
    for (const suffix of ['', '/files', '/issues', '/pulls']) {
      const res = await as(actor, api().get(`${priv.path}${suffix}`));
      expect([suffix, res.status]).toEqual([suffix, status]);
    }
  });

  it('reports the viewer permissions with the repository', async () => {
    const res = await api().get(pub.path).set(users.writer.auth);
    expect(res.body.data.permissions).toMatchObject({ role: 'write', canWrite: true, canAdmin: false, isOwner: false });
  });
});

describe('write access to code (was: any signed-in user could write)', () => {
  const file = { path: 'docs/notes.md', content: '# Notes\n', message: 'Add notes' };

  it.each<[Actor, number]>([
    ['anon', 401],
    ['stranger', 403],
    ['reader', 403],
    ['triager', 403],
    ['writer', 201],
    ['owner', 201],
  ])('create file as %s → %i', async (actor, status) => {
    const res = await as(actor, api().post(`${pub.path}/files`)).send(file);
    expect(res.status).toBe(status);
  });

  it.each<[Actor, number]>([
    ['stranger', 403],
    ['reader', 403],
    ['writer', 200],
  ])('delete file as %s → %i', async (actor, status) => {
    const res = await as(actor, api().delete(`${pub.path}/files`)).send({ path: 'README.md', message: 'Remove readme' });
    expect(res.status).toBe(status);
  });

  it.each<[Actor, number]>([
    ['stranger', 403],
    ['reader', 403],
    ['writer', 201],
  ])('create branch as %s → %i', async (actor, status) => {
    const res = await as(actor, api().post(`${pub.path}/branches`)).send({ branchName: 'feature' });
    expect(res.status).toBe(status);
  });

  it('strangers cannot delete branches', async () => {
    await api().post(`${pub.path}/branches`).set(users.owner.auth).send({ branchName: 'feature' });
    const res = await api().delete(`${pub.path}/branches/feature`).set(users.stranger.auth);
    expect(res.status).toBe(403);
  });
});

describe('admin and owner actions', () => {
  it.each<[Actor, number]>([
    ['stranger', 403],
    ['writer', 403],
    ['owner', 200],
  ])('settings as %s → %i', async (actor, status) => {
    const res = await as(actor, api().patch(`${pub.path}/settings`)).send({ description: 'updated' });
    expect(res.status).toBe(status);
  });

  it('rejects settings fields outside the allowlist', async () => {
    const res = await api().patch(`${pub.path}/settings`).set(users.owner.auth).send({ starsCount: 9999 });
    expect(res.status).toBe(422);
  });

  it('only the owner can delete; a write collaborator cannot', async () => {
    expect((await api().delete(pub.path).set(users.writer.auth)).status).toBe(403);
    expect((await api().delete(pub.path).set(users.owner.auth)).status).toBe(200);
  });

  it('collaborators are managed by admins only', async () => {
    const denied = await api().put(`${pub.path}/collaborators`).set(users.writer.auth).send({ username: 'stranger', permission: 'write' });
    expect(denied.status).toBe(403);
    const ok = await api().put(`${pub.path}/collaborators`).set(users.owner.auth).send({ username: 'stranger', permission: 'write' });
    expect(ok.status).toBe(200);
    const write = await api().post(`${pub.path}/files`).set(users.stranger.auth).send({ path: 'a.txt', content: 'a', message: 'a' });
    expect(write.status).toBe(201);
  });

  it('archived repositories are read-only', async () => {
    await Repository.updateOne({ _id: pub.id }, { isArchived: true });
    const res = await api().post(`${pub.path}/files`).set(users.owner.auth).send({ path: 'a.txt', content: 'a', message: 'a' });
    expect(res.status).toBe(403);
    const issue = await api().post(`${pub.path}/issues`).set(users.stranger.auth).send({ title: 'hi' });
    expect(issue.status).toBe(403);
  });
});

describe('issues (was: anyone could edit or close any issue)', () => {
  let number: number;
  beforeEach(async () => {
    const res = await api().post(`${pub.path}/issues`).set(users.reader.auth).send({ title: 'Bug', body: 'It broke' });
    expect(res.status).toBe(201);
    number = res.body.data.issue.number;
  });

  it('anyone signed in can open issues and comment on a public repo', async () => {
    const res = await api().post(`${pub.path}/issues/${number}/comments`).set(users.stranger.auth).send({ body: 'Same here' });
    expect(res.status).toBe(201);
  });

  it.each<[Actor, number]>([
    ['stranger', 403],
    ['reader', 200], // the author
    ['triager', 200],
    ['owner', 200],
  ])('edit title as %s → %i', async (actor, status) => {
    const res = await as(actor, api().patch(`${pub.path}/issues/${number}`)).send({ title: 'Renamed' });
    expect(res.status).toBe(status);
  });

  it.each<[Actor, number]>([
    ['stranger', 403],
    ['reader', 200],
    ['triager', 200],
  ])('close as %s → %i', async (actor, status) => {
    const res = await as(actor, api().post(`${pub.path}/issues/${number}/state`)).send({ state: 'closed' });
    expect(res.status).toBe(status);
  });

  it('only triage+ can change labels, even the author cannot', async () => {
    const label = await api().post(`${pub.path}/issues/labels`).set(users.owner.auth).send({ name: 'bug', color: '#d73a4a' });
    expect(label.status).toBe(201);
    const id = label.body.data.label._id;
    expect((await api().patch(`${pub.path}/issues/${number}`).set(users.reader.auth).send({ labels: [id] })).status).toBe(403);
    expect((await api().patch(`${pub.path}/issues/${number}`).set(users.triager.auth).send({ labels: [id] })).status).toBe(200);
  });

  it('labels and milestones are created by writers only', async () => {
    expect((await api().post(`${pub.path}/issues/labels`).set(users.stranger.auth).send({ name: 'x', color: 'ffffff' })).status).toBe(403);
    expect((await api().post(`${pub.path}/issues/milestones`).set(users.stranger.auth).send({ title: 'v1' })).status).toBe(403);
    expect((await api().post(`${pub.path}/issues/milestones`).set(users.writer.auth).send({ title: 'v1' })).status).toBe(201);
  });

  it('strangers cannot open issues on private repositories', async () => {
    const res = await api().post(`${priv.path}/issues`).set(users.stranger.auth).send({ title: 'x' });
    expect(res.status).toBe(404);
  });
});

describe('pull requests (was: anyone could merge or close)', () => {
  let number: number;
  beforeEach(async () => {
    await api().post(`${pub.path}/branches`).set(users.writer.auth).send({ branchName: 'feature' });
    await api().post(`${pub.path}/files`).set(users.writer.auth).send({ branch: 'feature', path: 'src/app.ts', content: 'x\n', message: 'Add app' });
    const res = await api().post(`${pub.path}/pulls`).set(users.writer.auth).send({ title: 'Feature', head: 'feature' });
    expect(res.status).toBe(201);
    number = res.body.data.pullRequest.number;
  });

  it.each<[Actor, number]>([
    ['anon', 401],
    ['stranger', 403],
    ['reader', 403],
    ['triager', 403],
  ])('merge as %s → %i', async (actor, status) => {
    const res = await as(actor, api().post(`${pub.path}/pulls/${number}/merge`)).send({});
    expect(res.status).toBe(status);
  });

  it('strangers cannot close; the author and triagers can', async () => {
    expect((await api().post(`${pub.path}/pulls/${number}/state`).set(users.stranger.auth).send({ state: 'closed' })).status).toBe(403);
    expect((await api().post(`${pub.path}/pulls/${number}/state`).set(users.triager.auth).send({ state: 'closed' })).status).toBe(200);
    expect((await api().post(`${pub.path}/pulls/${number}/state`).set(users.writer.auth).send({ state: 'open' })).status).toBe(200);
  });

  it('authors cannot approve their own pull request', async () => {
    const res = await api().post(`${pub.path}/pulls/${number}/reviews`).set(users.writer.auth).send({ state: 'approved' });
    expect(res.status).toBe(403);
    const other = await api().post(`${pub.path}/pulls/${number}/reviews`).set(users.stranger.auth).send({ state: 'approved' });
    expect(other.status).toBe(200);
  });

  it('rejects an invalid review state instead of crashing', async () => {
    const res = await api().post(`${pub.path}/pulls/${number}/reviews`).set(users.stranger.auth).send({ state: 'lgtm' });
    expect(res.status).toBe(422);
  });
});
