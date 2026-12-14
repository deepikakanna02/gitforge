import mongoose from 'mongoose';
import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { Repository } from '../src/models/Repository.model';
import { Issue } from '../src/models/Issue.model';
import { File } from '../src/models/File.model';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let other: TestUser;
let repo: { id: string; fullName: string; path: string };

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser({ username: 'owner' });
  other = await createUser({ username: 'other' });
  repo = await createRepo(owner, { name: 'project' });
});

const write = (path: string, content: string, branch?: string, user = owner) =>
  api().post(`${repo.path}/files`).set(user.auth).send({ path, content, message: `Update ${path}`, branch });

describe('file tree (was: nested files were never listed)', () => {
  it('lists folders derived from nested paths, then files', async () => {
    await write('src/index.ts', 'export {}\n');
    await write('src/lib/util.ts', 'export const x = 1\n');
    await write('package.json', '{}\n');

    const root = await api().get(`${repo.path}/files`);
    expect(root.status).toBe(200);
    expect(root.body.data.files.map((f: { name: string; type: string }) => `${f.type}:${f.name}`)).toEqual([
      'directory:src',
      'file:package.json',
      'file:README.md',
    ]);

    const src = await api().get(`${repo.path}/files`).query({ path: 'src' });
    expect(src.body.data.files.map((f: { name: string; type: string }) => `${f.type}:${f.name}`)).toEqual(['directory:lib', 'file:index.ts']);

    const file = await api().get(`${repo.path}/file`).query({ path: 'src/lib/util.ts' });
    expect(file.status).toBe(200);
    expect(file.body.data.file.content).toBe('export const x = 1\n');
  });

  it('404s for a missing directory and unknown branch', async () => {
    expect((await api().get(`${repo.path}/files`).query({ path: 'nope' })).status).toBe(404);
    expect((await api().get(`${repo.path}/files`).query({ branch: 'nope' })).status).toBe(404);
  });
});

describe('file validation', () => {
  it.each([
    ['../escape.txt'],
    ['/abs.txt'],
    ['a//b.txt'],
    ['dir/'],
    ['back\\slash.txt'],
  ])('rejects unsafe path %s', async (path) => {
    expect((await write(path, 'x')).status).toBe(422);
  });

  it('rejects binary content, oversize content and empty commit messages', async () => {
    expect((await write('bin.dat', 'a\u0000b')).status).toBe(422);
    expect((await write('big.txt', 'x'.repeat(1024 * 1024 + 1))).status).toBe(422);
    const res = await api().post(`${repo.path}/files`).set(owner.auth).send({ path: 'a.txt', content: 'a', message: '  ' });
    expect(res.status).toBe(422);
  });

  it('does not let a path be both a file and a folder', async () => {
    await write('thing', 'file\n');
    expect((await write('thing/child.txt', 'x')).status).toBe(409);
    await write('dir/a.txt', 'a\n');
    expect((await write('dir', 'x')).status).toBe(409);
  });

  it('refuses a commit with no changes', async () => {
    await write('a.txt', 'same\n');
    expect((await write('a.txt', 'same\n')).status).toBe(400);
  });

  it('records real line stats and parent links on commits', async () => {
    await write('a.txt', 'one\ntwo\n');
    const res = await write('a.txt', 'three\nfour\n');
    expect(res.body.data.commit.additions).toBe(2);
    expect(res.body.data.commit.deletions).toBe(2);
    const commits = await api().get(`${repo.path}/commits`);
    const [latest, previous] = commits.body.data.commits;
    expect(latest.parents).toEqual([previous.sha]);
  });
});

describe('branches', () => {
  it('validates names and source branch', async () => {
    const bad = await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'bad..name' });
    expect(bad.status).toBe(422);
    const noSource = await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'x', fromBranch: 'missing' });
    expect(noSource.status).toBe(404);
  });

  it('can re-create a branch after deleting it (was: duplicate key error)', async () => {
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    await write('f.txt', 'f\n', 'feature');
    expect((await api().delete(`${repo.path}/branches/feature`).set(owner.auth)).status).toBe(200);
    const again = await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    expect(again.status).toBe(201);
    const files = await api().get(`${repo.path}/files`).query({ branch: 'feature' });
    expect(files.body.data.files.map((f: { name: string }) => f.name)).toEqual(['README.md']);
  });

  it('refuses to delete the default branch', async () => {
    expect((await api().delete(`${repo.path}/branches/main`).set(owner.auth)).status).toBe(400);
  });
});

describe('settings', () => {
  it('renaming updates the full name so the new URL works (was: repo became unreachable)', async () => {
    const res = await api().patch(`${repo.path}/settings`).set(owner.auth).send({ name: 'renamed' });
    expect(res.status).toBe(200);
    expect(res.body.data.repository.fullName).toBe('owner/renamed');
    expect((await api().get('/api/repositories/owner/renamed')).status).toBe(200);
    expect((await api().get('/api/repositories/owner/project')).status).toBe(404);
  });

  it('rejects a rename onto an existing repository and an unknown default branch', async () => {
    await createRepo(owner, { name: 'taken' });
    expect((await api().patch(`${repo.path}/settings`).set(owner.auth).send({ name: 'taken' })).status).toBe(409);
    expect((await api().patch(`${repo.path}/settings`).set(owner.auth).send({ defaultBranch: 'nope' })).status).toBe(400);
  });

  it('keeps isPrivate and visibility in sync', async () => {
    const res = await api().patch(`${repo.path}/settings`).set(owner.auth).send({ visibility: 'private' });
    expect(res.body.data.repository.isPrivate).toBe(true);
  });
});

describe('fork (was: crashed on duplicate commit SHAs)', () => {
  it('copies files and history with fresh commit ids', async () => {
    await write('src/a.ts', 'a\n');
    const res = await api().post(`${repo.path}/fork`).set(other.auth);
    expect(res.status).toBe(201);
    expect(res.body.data.repository.fullName).toBe('other/project');
    const files = await api().get('/api/repositories/other/project/files').query({ path: 'src' });
    expect(files.body.data.files.map((f: { name: string }) => f.name)).toEqual(['a.ts']);
    const commits = await api().get('/api/repositories/other/project/commits');
    expect(commits.body.data.commits).toHaveLength(2);
  });

  it('picks a free name when the user already has one with that name', async () => {
    await createRepo(other, { name: 'project' });
    const res = await api().post(`${repo.path}/fork`).set(other.auth);
    expect(res.body.data.repository.fullName).toBe('other/project-1');
  });

  it('refuses forking your own repository and double forks', async () => {
    expect((await api().post(`${repo.path}/fork`).set(owner.auth)).status).toBe(400);
    await api().post(`${repo.path}/fork`).set(other.auth);
    expect((await api().post(`${repo.path}/fork`).set(other.auth)).status).toBe(409);
  });
});

describe('stars and views', () => {
  it('toggles stars without double counting', async () => {
    const results = await Promise.all([
      api().post(`${repo.path}/star`).set(other.auth),
      api().post(`${repo.path}/star`).set(other.auth),
    ]);
    const final = await Repository.findById(repo.id).lean();
    const starred = results.filter((r) => r.body.data.starred).length;
    expect(final!.starsCount).toBe(starred === 2 ? 1 : 0);
    expect(final!.starsCount).toBeGreaterThanOrEqual(0);
  });

  it('counts views only on repository page loads, not on writes', async () => {
    await write('a.txt', 'a\n');
    await api().get(`${repo.path}/files`);
    expect((await Repository.findById(repo.id).lean())!.viewsCount).toBe(0);
    await api().get(repo.path);
    expect((await Repository.findById(repo.id).lean())!.viewsCount).toBe(1);
  });
});

describe('deleting a repository', () => {
  it('removes its issues, pull requests and files too', async () => {
    await api().post(`${repo.path}/issues`).set(other.auth).send({ title: 'x' });
    await api().delete(repo.path).set(owner.auth);
    expect(await Issue.countDocuments({ repository: repo.id })).toBe(0);
    expect(await File.countDocuments({ repository: repo.id })).toBe(0);
  });
});

describe('repository creation', () => {
  it('validates the name', async () => {
    for (const name of ['', 'has space', '..', 'x.git', 'a'.repeat(101)]) {
      const res = await api().post('/api/repositories').set(owner.auth).send({ name });
      expect([name, res.status]).toEqual([name, 422]);
    }
  });

  it('rejects a duplicate name with 409', async () => {
    const res = await api().post('/api/repositories').set(owner.auth).send({ name: 'project' });
    expect(res.status).toBe(409);
  });
});

describe('repositories stored before later fields existed', () => {
  it('answers with schema defaults and a resolved owner', async () => {
    // Written straight to the collection, as an early version of the app would have stored it.
    await Repository.collection.insertOne({
      name: 'legacy',
      fullName: 'owner/legacy',
      owner: new mongoose.Types.ObjectId(owner.id),
      branches: ['main'],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await api().get('/api/repositories/owner/legacy');
    expect(res.status).toBe(200);
    const r = res.body.data.repository;
    expect(r.owner.username).toBe('owner');
    expect(r.ownerType).toBe('User');
    expect(r.topics).toEqual([]);
    expect(r.tags).toEqual([]);
    expect(r.defaultBranch).toBe('main');
    expect(r.isPrivate).toBe(false);
    expect(res.body.data.permissions.role).toBe('read');

    const mine = await api().get('/api/repositories/owner/legacy').set(owner.auth);
    expect(mine.body.data.permissions.role).toBe('owner');
  });
});
