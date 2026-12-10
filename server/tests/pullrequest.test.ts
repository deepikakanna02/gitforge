import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let repo: { id: string; fullName: string; path: string };

const write = (path: string, content: string, branch = 'main') =>
  api().post(`${repo.path}/files`).set(owner.auth).send({ path, content, message: `Edit ${path}`, branch });
const read = async (path: string, branch = 'main') =>
  (await api().get(`${repo.path}/file`).query({ path, branch })).body.data?.file?.content;
const open = (head: string, extra: Record<string, unknown> = {}) =>
  api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: `Merge ${head}`, head, ...extra });

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser({ username: 'owner' });
  repo = await createRepo(owner, { name: 'project' });
  await write('shared.txt', 'base\n');
  await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
});

describe('opening pull requests', () => {
  it('validates branches', async () => {
    expect((await open('missing')).status).toBe(400);
    expect((await open('main')).status).toBe(400); // same as base
    expect((await open('feature')).status).toBe(400); // nothing to merge yet
  });

  it('computes stats and blocks duplicates', async () => {
    await write('new.txt', 'a\nb\n', 'feature');
    const res = await open('feature');
    expect(res.status).toBe(201);
    expect(res.body.data.pullRequest).toMatchObject({ additions: 2, deletions: 0, changedFiles: 1, isMergeable: true });
    expect((await open('feature')).status).toBe(409);
  });
});

describe('merging (was: only flipped state; no files moved)', () => {
  it('applies the head branch changes to the base branch', async () => {
    await write('shared.txt', 'changed on feature\n', 'feature');
    await write('src/new.ts', 'export {}\n', 'feature');
    const pr = await open('feature');
    const merged = await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({ mergeMethod: 'squash' });
    expect(merged.status).toBe(200);
    expect(merged.body.data.pullRequest.state).toBe('merged');
    expect(merged.body.data.pullRequest.mergeCommitSha).toMatch(/^[0-9a-f]{40}$/);

    expect(await read('shared.txt')).toBe('changed on feature\n');
    expect(await read('src/new.ts')).toBe('export {}\n');
  });

  it('keeps changes made on the base branch after the branch was created', async () => {
    await write('base-only.txt', 'from main\n', 'main');
    await write('feature-only.txt', 'from feature\n', 'feature');
    const pr = await open('feature');
    await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({});
    expect(await read('base-only.txt')).toBe('from main\n');
    expect(await read('feature-only.txt')).toBe('from feature\n');
  });

  it('propagates deletions made on the head branch', async () => {
    await api().delete(`${repo.path}/files`).set(owner.auth).send({ path: 'shared.txt', message: 'Remove', branch: 'feature' });
    const pr = await open('feature');
    await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({});
    expect(await read('shared.txt')).toBeUndefined();
  });

  it('refuses to overwrite when both branches changed the same file', async () => {
    await write('shared.txt', 'main version\n', 'main');
    await write('shared.txt', 'feature version\n', 'feature');
    const pr = await open('feature');
    expect(pr.body.data.pullRequest.isMergeable).toBe(false);
    const res = await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({});
    expect(res.status).toBe(409);
    expect(res.body.errors).toEqual([{ path: 'shared.txt' }]);
    expect(await read('shared.txt')).toBe('main version\n');
  });

  it('cannot merge twice, merge a closed PR, or reopen a merged one', async () => {
    await write('x.txt', 'x\n', 'feature');
    const n = (await open('feature')).body.data.pullRequest.number;
    expect((await api().post(`${repo.path}/pulls/${n}/merge`).set(owner.auth).send({})).status).toBe(200);
    expect((await api().post(`${repo.path}/pulls/${n}/merge`).set(owner.auth).send({})).status).toBe(400);
    expect((await api().post(`${repo.path}/pulls/${n}/state`).set(owner.auth).send({ state: 'open' })).status).toBe(400);
  });

  it('rejects an unknown merge method', async () => {
    await write('x.txt', 'x\n', 'feature');
    const n = (await open('feature')).body.data.pullRequest.number;
    expect((await api().post(`${repo.path}/pulls/${n}/merge`).set(owner.auth).send({ mergeMethod: 'yolo' })).status).toBe(422);
  });
});

describe('issue state transitions', () => {
  it('explicit state is idempotent and counts stay correct', async () => {
    const issue = await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'x' });
    const n = issue.body.data.issue.number;
    await api().post(`${repo.path}/issues/${n}/state`).set(owner.auth).send({ state: 'closed' });
    await api().post(`${repo.path}/issues/${n}/state`).set(owner.auth).send({ state: 'closed' });
    const r = await api().get(repo.path);
    expect(r.body.data.repository.openIssuesCount).toBe(0);
    // No body keeps the old toggle behaviour
    const toggled = await api().post(`${repo.path}/issues/${n}/state`).set(owner.auth);
    expect(toggled.body.data.issue.state).toBe('open');
  });

  it('rejects labels from another repository', async () => {
    const otherRepo = await createRepo(owner, { name: 'other' });
    const label = await api().post(`${otherRepo.path}/issues/labels`).set(owner.auth).send({ name: 'bug', color: 'ff0000' });
    const res = await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'x', labels: [label.body.data.label._id] });
    expect(res.status).toBe(400);
  });

  it('validates label colour instead of crashing (was: 500)', async () => {
    const res = await api().post(`${repo.path}/issues/labels`).set(owner.auth).send({ name: 'bug' });
    expect(res.status).toBe(422);
  });
});
