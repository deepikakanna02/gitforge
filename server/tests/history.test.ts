import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { Commit } from '../src/models/Commit.model';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let repo: { id: string; fullName: string; path: string };

const write = (path: string, content: string, branch = 'main') =>
  api().post(`${repo.path}/files`).set(owner.auth).send({ path, content, message: `Edit ${path}`, branch });

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser({ username: 'owner' });
  repo = await createRepo(owner, { name: 'project' });
  await write('notes.txt', 'one\ntwo\nthree\n');
  await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
});

describe('per-commit diffs', () => {
  it('records line changes on new commits and serves them by full or short sha', async () => {
    const res = await write('notes.txt', 'one\nTWO\nthree\n');
    const sha: string = res.body.data.commit.sha;

    const full = await api().get(`${repo.path}/commits/${sha}`);
    expect(full.status).toBe(200);
    const [file] = full.body.data.commit.files;
    expect(file).toMatchObject({ path: 'notes.txt', status: 'modified', additions: 1, deletions: 1 });
    expect(file.hunks[0].lines).toEqual([[' ', 'one'], ['-', 'two'], ['+', 'TWO'], [' ', 'three']]);

    const short = await api().get(`${repo.path}/commits/${sha.slice(0, 7)}`);
    expect(short.body.data.commit.sha).toBe(sha);
  });

  it('keeps hunks out of the commit list', async () => {
    await write('notes.txt', 'changed\n');
    const list = await api().get(`${repo.path}/commits`).query({ branch: 'main' });
    expect(list.status).toBe(200);
    for (const c of list.body.data.commits) for (const f of c.files) expect(f.hunks).toBeUndefined();
  });

  it('answers 404 for unknown and malformed commit ids', async () => {
    expect((await api().get(`${repo.path}/commits/${'a'.repeat(40)}`)).status).toBe(404);
    expect((await api().get(`${repo.path}/commits/not-a-sha`)).status).toBe(422);
  });

  it('still serves commits recorded before hunks existed', async () => {
    const res = await write('notes.txt', 'legacy\n');
    await Commit.updateOne({ sha: res.body.data.commit.sha }, { $unset: { 'files.0.hunks': 1 } });
    const old = await api().get(`${repo.path}/commits/${res.body.data.commit.sha}`);
    expect(old.status).toBe(200);
    expect(old.body.data.commit.files[0].hunks).toBeUndefined();
    expect(old.body.data.commit.files[0].additions).toBe(1);
  });
});

describe('branch compare', () => {
  it('shows only what the branch changed, with hunks and its commits', async () => {
    await write('main-only.txt', 'from main\n', 'main'); // must not appear as a removal
    await write('notes.txt', 'one\ntwo\nthree\nfour\n', 'feature');
    await write('new.ts', 'export {}\n', 'feature');

    const res = await api().get(`${repo.path}/compare`).query({ base: 'main', head: 'feature' });
    expect(res.status).toBe(200);
    const cmp = res.body.data.comparison;
    expect(cmp).toMatchObject({ base: 'main', head: 'feature', additions: 2, deletions: 0, changedFiles: 2, conflicts: [] });
    expect(cmp.files.map((f: { path: string }) => f.path)).toEqual(['new.ts', 'notes.txt']);
    const notes = cmp.files.find((f: { path: string }) => f.path === 'notes.txt');
    expect(notes.hunks[0].lines.at(-1)).toEqual(['+', 'four']);
    expect(cmp.commits).toHaveLength(2);
  });

  it('flags files changed on both branches as conflicts', async () => {
    await write('notes.txt', 'main edit\n', 'main');
    await write('notes.txt', 'feature edit\n', 'feature');
    const cmp = (await api().get(`${repo.path}/compare`).query({ base: 'main', head: 'feature' })).body.data.comparison;
    expect(cmp.conflicts).toEqual(['notes.txt']);
    expect(cmp.files[0]).toMatchObject({ path: 'notes.txt', conflict: true });
  });

  it('validates branches', async () => {
    expect((await api().get(`${repo.path}/compare`).query({ base: 'main', head: 'nope' })).status).toBe(404);
    expect((await api().get(`${repo.path}/compare`).query({ base: 'main', head: 'main' })).status).toBe(400);
  });
});

describe('pull request files', () => {
  it('diffs live while open and serves the merge commit once merged', async () => {
    await write('notes.txt', 'one\ntwo\nthree\nfour\n', 'feature');
    const pr = await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Add four', head: 'feature' });
    const n = pr.body.data.pullRequest.number;

    const open = await api().get(`${repo.path}/pulls/${n}/files`);
    expect(open.body.data).toMatchObject({ source: 'branches', additions: 1, deletions: 0 });
    expect(open.body.data.files[0].hunks).toBeDefined();

    await api().post(`${repo.path}/pulls/${n}/merge`).set(owner.auth).send({});
    const merged = await api().get(`${repo.path}/pulls/${n}/files`);
    expect(merged.body.data).toMatchObject({ source: 'merge_commit', recorded: true });
    expect(merged.body.data.files[0]).toMatchObject({ path: 'notes.txt', additions: 1 });
    expect(merged.body.data.files[0].hunks[0].lines.at(-1)).toEqual(['+', 'four']);
  });
});
