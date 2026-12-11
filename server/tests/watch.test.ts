import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, addCollaborator, TestUser } from './helpers';
import { Notification } from '../src/models/Notification.model';
import { Repository } from '../src/models/Repository.model';
import { Watch } from '../src/models/Social.model';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let watcher: TestUser;
let repo: { id: string; fullName: string; path: string };

const watch = (user: TestUser, r = repo) => api().post(`${r.path}/watch`).set(user.auth);
const inbox = (user: TestUser) => Notification.find({ recipient: user.id }).sort({ createdAt: 1 }).lean();

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser();
  watcher = await createUser();
  repo = await createRepo(owner, { name: 'project' });
});

describe('watching', () => {
  it('toggles, counts once per person, and shows on the repository', async () => {
    expect((await api().post(`${repo.path}/watch`)).status).toBe(401);

    const on = await watch(watcher);
    expect(on.status).toBe(200);
    expect(on.body.data).toEqual({ watching: true, watchersCount: 1 });
    const view = await api().get(repo.path).set(watcher.auth);
    expect(view.body.data).toMatchObject({ isWatching: true, repository: { watchersCount: 1 } });
    expect((await api().get(repo.path)).body.data.isWatching).toBe(false);

    // Two quick clicks from two tabs: the count still matches who is really watching.
    const [a, b] = await Promise.all([watch(owner), watch(owner)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const count = (await Repository.findById(repo.id).lean())!.watchersCount;
    expect(count).toBe(await Watch.countDocuments({ repository: repo.id }));

    const off = await watch(watcher);
    expect(off.body.data.watching).toBe(false);
    expect((await api().get(repo.path).set(watcher.auth)).body.data.isWatching).toBe(false);
  });

  it("can't watch a private repository you can't see", async () => {
    const secret = await createRepo(owner, { name: 'secret', isPrivate: true });
    expect((await watch(watcher, secret)).status).toBe(404);
  });
});

describe('watcher notifications', () => {
  it('tells watchers about new issues and pull requests, but not the person who did it', async () => {
    await watch(watcher);
    await watch(owner);
    const issue = await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'Bug' });
    expect(issue.status).toBe(201);
    await api().post(`${repo.path}/files`).set(owner.auth).send({ path: 'a.txt', content: 'a\n', message: 'Add a', branch: 'main' });
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    await api().post(`${repo.path}/files`).set(owner.auth).send({ path: 'b.txt', content: 'b\n', message: 'Add b', branch: 'feature' });
    const pr = await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Add b', head: 'feature' });
    expect(pr.status).toBe(201);

    const got = await inbox(watcher);
    expect(got.map((n) => [n.type, n.link])).toEqual([
      ['issue', `/${repo.fullName}/issues/1`],
      ['pull_request', `/${repo.fullName}/pull/${pr.body.data.pullRequest.number}`],
    ]);
    expect(await inbox(owner)).toHaveLength(0);
  });

  it('does not notify the repository owner twice when they also watch', async () => {
    await watch(owner);
    await api().post(`${repo.path}/issues`).set(watcher.auth).send({ title: 'From a visitor' });
    expect((await inbox(owner)).filter((n) => n.type === 'issue')).toHaveLength(1);
  });

  it('tells watchers when a pull request is merged, skipping its author (already told)', async () => {
    const author = await createUser();
    await addCollaborator(repo.id, author, 'write');
    await watch(watcher);
    await watch(author);
    await api().post(`${repo.path}/branches`).set(author.auth).send({ branchName: 'feature' });
    await api().post(`${repo.path}/files`).set(author.auth).send({ path: 'b.txt', content: 'b\n', message: 'Add b', branch: 'feature' });
    const pr = await api().post(`${repo.path}/pulls`).set(author.auth).send({ title: 'Add b', head: 'feature' });
    await Notification.deleteMany({});
    const merged = await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({});
    expect(merged.status).toBe(200);

    expect((await inbox(watcher)).map((n) => n.title)).toEqual(['PR merged: Add b']);
    expect((await inbox(author)).map((n) => n.title)).toEqual(['PR merged: Add b']); // the existing author notice, once
  });

  it('tells watchers when a release is published, not while it is a draft', async () => {
    await watch(watcher);
    await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1', name: 'One', draft: true });
    expect(await inbox(watcher)).toHaveLength(0);
    const pub = await api().patch(`${repo.path}/releases/v1`).set(owner.auth).send({ draft: false });
    expect(pub.status).toBe(200);
    expect((await inbox(watcher)).map((n) => [n.type, n.title])).toEqual([['release', 'New release: One']]);
  });

  it('stops notifying watchers who lose access to a private repository', async () => {
    const secret = await createRepo(owner, { name: 'secret', isPrivate: true });
    await addCollaborator(secret.id, watcher, 'read');
    expect((await watch(watcher, secret)).status).toBe(200);
    await Repository.updateOne({ _id: secret.id }, { $set: { collaborators: [] } });
    await api().post(`${secret.path}/issues`).set(owner.auth).send({ title: 'Private bug' });
    expect(await inbox(watcher)).toHaveLength(0);
  });
});
