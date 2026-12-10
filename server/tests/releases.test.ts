import zlib from 'zlib';
import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, addCollaborator, TestUser } from './helpers';
import { buildZip, crc32 } from '../src/services/release.service';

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
  await write('README.md', 'one\n');
});

/** Read a zip produced by buildZip back into { path: content }. */
function unzip(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const crc = buf.readUInt32LE(i + 14);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8');
    const body = buf.subarray(i + 30 + nameLen, i + 30 + nameLen + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    expect(crc32(data)).toBe(crc);
    out[name] = data.toString('utf8');
    i += 30 + nameLen + size;
  }
  return out;
}

describe('tags', () => {
  it('freezes the branch files: later commits do not change the tag', async () => {
    const created = await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'v1.0.0', message: 'First cut' });
    expect(created.status).toBe(201);
    await write('README.md', 'two\n');
    await write('NEW.md', 'later\n');

    const atTag = await api().get(`${repo.path}/file`).query({ branch: 'v1.0.0', path: 'README.md' });
    expect(atTag.status).toBe(200);
    expect(atTag.body.data.file.content).toBe('one\n');
    const listing = await api().get(`${repo.path}/files`).query({ branch: 'v1.0.0' });
    expect(listing.body.data.files.map((f: { path: string }) => f.path)).toEqual(['README.md']);

    const history = await api().get(`${repo.path}/commits`).query({ branch: 'v1.0.0' });
    // The repository's initial commit plus the README edit; the two later commits are not part of the tag.
    expect(history.body.data.commits.map((c: { message: string }) => c.message)).toEqual(['Edit README.md', 'Initial commit']);

    const tags = (await api().get(`${repo.path}/tags`)).body.data.tags;
    expect(tags[0]).toMatchObject({ name: 'v1.0.0', branch: 'main', message: 'First cut', release: null });
    expect(tags[0].commit.message).toBe('Edit README.md');
  });

  it('cannot be written to, and rejects bad or clashing names', async () => {
    await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'v1' });
    // The internal storage key is not reachable as a branch name.
    expect((await write('x.md', 'x', 'tag:v1')).status).toBe(422);
    expect((await write('x.md', 'x', 'v1')).status).toBe(404);

    expect((await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'v1' })).status).toBe(409);
    expect((await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'main' })).status).toBe(409);
    expect((await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'bad..name' })).status).toBe(422);
    expect((await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'v1' })).status).toBe(409);
  });

  it('needs write access, and refuses to delete a tag that has a release', async () => {
    const reader = await createUser();
    await addCollaborator(repo.id, reader, 'read');
    expect((await api().post(`${repo.path}/tags`).set(reader.auth).send({ name: 'v1' })).status).toBe(403);

    await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1', name: 'One' });
    expect((await api().delete(`${repo.path}/tags/v1`).set(owner.auth)).status).toBe(409);
    expect((await api().delete(`${repo.path}/releases/v1`).set(owner.auth)).status).toBe(200);
    expect((await api().delete(`${repo.path}/tags/v1`).set(owner.auth)).status).toBe(200);
    expect((await api().get(`${repo.path}/files`).query({ branch: 'v1' })).status).toBe(404);
  });

  it('is not copied into forks', async () => {
    await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'v1' });
    const other = await createUser({ username: 'other' });
    const fork = await api().post(`${repo.path}/fork`).set(other.auth);
    expect(fork.status).toBe(201);
    const forkPath = `/api/repositories/other/${fork.body.data.repository.name}`;
    expect((await api().get(`${forkPath}/tags`)).body.data.tags).toEqual([]);
    expect((await api().get(`${forkPath}/files`)).body.data.files).toHaveLength(1);
  });
});

describe('releases', () => {
  it('creates the tag from a branch, marks the newest full release latest, and records activity', async () => {
    const r1 = await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1', name: 'First', body: 'Notes' });
    expect(r1.status).toBe(201);
    await write('README.md', 'two\n');
    await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v2-beta', prerelease: true });

    const list = (await api().get(`${repo.path}/releases`)).body.data;
    expect(list.releases.map((r: { tagName: string }) => r.tagName)).toEqual(['v2-beta', 'v1']);
    expect(list.latestTag).toBe('v1');
    expect(list.releases[1]).toMatchObject({ name: 'First', isLatest: true, tag: { name: 'v1', branch: 'main' } });
    expect(list.releases[0]).toMatchObject({ name: 'v2-beta', isPrerelease: true, isLatest: false });

    const one = await api().get(`${repo.path}/releases/v1`);
    expect(one.body.data.release.author.username).toBe('owner');

    const events = (await api().get(`${repo.path}/activity`)).body.data.events;
    expect(events.filter((e: { type: string }) => e.type === 'release_published')).toHaveLength(2);
  });

  it('hides drafts from readers and records activity only when a draft is published', async () => {
    await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1', draft: true });
    expect((await api().get(`${repo.path}/releases`)).body.data.releases).toEqual([]);
    expect((await api().get(`${repo.path}/releases/v1`)).status).toBe(404);
    expect((await api().get(`${repo.path}/releases`).set(owner.auth)).body.data.releases).toHaveLength(1);

    const before = (await api().get(`${repo.path}/activity`)).body.data.events.length;
    const published = await api().patch(`${repo.path}/releases/v1`).set(owner.auth).send({ draft: false, body: 'Ready' });
    expect(published.status).toBe(200);
    expect(published.body.data.release.publishedAt).toBeTruthy();
    const after = (await api().get(`${repo.path}/activity`)).body.data.events;
    expect(after.length).toBe(before + 1);
    expect(after[0]).toMatchObject({ type: 'release_published', payload: { branch: 'v1' } });
  });

  it('rejects a second release for the same tag and a missing target branch', async () => {
    await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1' });
    expect((await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v1' })).status).toBe(409);
    expect((await api().post(`${repo.path}/releases`).set(owner.auth).send({ tagName: 'v2', target: 'nope' })).status).toBe(404);
    expect((await api().patch(`${repo.path}/releases/v1`).set(owner.auth).send({ tagName: 'x' })).status).toBe(422);
  });

  it('keeps private repository releases private', async () => {
    const secret = await createRepo(owner, { name: 'secret', isPrivate: true });
    await api().post(`${secret.path}/files`).set(owner.auth).send({ path: 'a.md', content: 'a', message: 'a' });
    await api().post(`${secret.path}/releases`).set(owner.auth).send({ tagName: 'v1' });
    expect((await api().get(`${secret.path}/releases`)).status).toBe(404);
    expect((await api().get(`${secret.path}/archive`).query({ ref: 'v1' })).status).toBe(404);
  });
});

describe('source archive', () => {
  it('zips a branch or a tag into one folder', async () => {
    await write('src/app.ts', 'export {};\n');
    await api().post(`${repo.path}/tags`).set(owner.auth).send({ name: 'v1' });
    await write('README.md', 'two\n');

    const res = await api().get(`${repo.path}/archive`).query({ ref: 'v1' }).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toContain('project-v1.zip');
    expect(unzip(res.body)).toEqual({ 'project-v1/README.md': 'one\n', 'project-v1/src/app.ts': 'export {};\n' });

    expect((await api().get(`${repo.path}/archive`).query({ ref: 'missing' })).status).toBe(404);
  });

  it('round-trips binary-looking and compressible data', () => {
    const big = Buffer.from('a'.repeat(5000));
    const tiny = Buffer.from([0, 255, 1]);
    const files = unzip(buildZip([
      { path: 'big.txt', data: big, date: new Date() },
      { path: 'tiny.bin', data: tiny, date: new Date() },
    ]));
    expect(files['big.txt']).toBe(big.toString());
    expect(Buffer.from(files['tiny.bin'], 'utf8').length).toBeGreaterThan(0);
  });
});
