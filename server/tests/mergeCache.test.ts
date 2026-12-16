import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { checkMerge, mergeCheckCache, mergeCheckStats, resetMergeCheckStats } from '../src/services/mergeCheck.service';
import { LruCache } from '../src/utils/lruCache';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let repo: { id: string; fullName: string; path: string };

const write = (path: string, content: string, branch = 'main') =>
  api().post(`${repo.path}/files`).set(owner.auth).send({ path, content, message: `Edit ${path}`, branch });
const view = (n: number) => api().get(`${repo.path}/pulls/${n}`);
const stats = (res: { body: { data: { pullRequest: Record<string, unknown> } } }) => {
  const { additions, deletions, changedFiles, isMergeable } = res.body.data.pullRequest;
  return { additions, deletions, changedFiles, isMergeable };
};

let number: number;

beforeEach(async () => {
  await clearTestDb();
  mergeCheckCache.clear();
  resetMergeCheckStats();
  owner = await createUser({ username: 'owner' });
  repo = await createRepo(owner, { name: 'project' });
  await write('shared.txt', 'one\ntwo\nthree\n');
  await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
  await write('new.txt', 'a\nb\n', 'feature');
  const pr = await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Feature', head: 'feature' });
  number = pr.body.data.pullRequest.number;
});

describe('merge check cache on the pull request page', () => {
  it('computes once, then answers repeat views from the cache with the same result', async () => {
    const first = await view(number);
    const second = await view(number);
    const third = await view(number);
    expect(first.headers['x-merge-cache']).toBe('miss');
    expect(second.headers['x-merge-cache']).toBe('hit');
    expect(third.headers['x-merge-cache']).toBe('hit');
    expect(stats(second)).toEqual(stats(first));
    expect(stats(first)).toEqual({ additions: 2, deletions: 0, changedFiles: 1, isMergeable: true });
    expect(mergeCheckStats()).toMatchObject({ views: 3, hits: 2, shared: 0, computed: 1 });
  });

  it('recomputes after a commit to the head branch', async () => {
    await view(number);
    await write('more.txt', 'x\ny\nz\n', 'feature');
    const after = await view(number);
    expect(after.headers['x-merge-cache']).toBe('miss');
    expect(stats(after)).toEqual({ additions: 5, deletions: 0, changedFiles: 2, isMergeable: true });
    expect((await view(number)).headers['x-merge-cache']).toBe('hit');
  });

  it('recomputes after a commit to the base branch, and shows a new conflict at once', async () => {
    await write('shared.txt', 'one\nTWO (feature)\nthree\n', 'feature');
    expect(stats(await view(number)).isMergeable).toBe(true);
    await write('shared.txt', 'one\nTWO (main)\nthree\n', 'main');
    const after = await view(number);
    expect(after.headers['x-merge-cache']).toBe('miss');
    expect(stats(after).isMergeable).toBe(false);
  });

  it('stores the fresh head and base commits on the pull request', async () => {
    const before = (await view(number)).body.data.pullRequest;
    await write('more.txt', 'x\n', 'feature');
    const after = (await view(number)).body.data.pullRequest;
    expect(after.head.sha).not.toBe(before.head.sha);
    expect(after.base.sha).toBe(before.base.sha);
    const cached = (await view(number)).body.data.pullRequest;
    expect(cached.head.sha).toBe(after.head.sha);
  });

  it('is not fooled by a head branch deleted and recreated with the same latest commit', async () => {
    // Recreating a branch copies files without making a commit and old commits stay behind,
    // so the branch's latest commit looks the same while its files are different.
    expect(stats(await view(number)).changedFiles).toBe(1);
    expect((await api().post(`${repo.path}/pulls/${number}/state`).set(owner.auth).send({ state: 'closed' })).status).toBe(200);
    expect((await api().delete(`${repo.path}/branches/feature`).set(owner.auth)).status).toBe(200);
    expect((await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' })).status).toBe(201);
    expect((await api().post(`${repo.path}/pulls/${number}/state`).set(owner.auth).send({ state: 'open' })).status).toBe(200);

    const after = await view(number);
    expect(after.headers['x-merge-cache']).toBe('miss');
    expect(stats(after).changedFiles).toBe(0);
  });

  it('lets views that arrive together share one comparison', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => checkMerge(repo.id, 'main', 'feature')));
    expect(results.map((r) => r.cache).sort()).toEqual(['miss', 'shared', 'shared', 'shared']);
    expect(new Set(results.map((r) => JSON.stringify({ ...r, cache: undefined }))).size).toBe(1);
    expect(mergeCheckStats()).toMatchObject({ views: 4, hits: 0, shared: 3, computed: 1, hitRate: 0.75 });
    expect((await checkMerge(repo.id, 'main', 'feature')).cache).toBe('hit');
    expect(mergeCheckStats()).toMatchObject({ views: 5, hits: 1, shared: 3, computed: 1 });
  });

  it('does not touch merged or closed pull requests', async () => {
    await api().post(`${repo.path}/pulls/${number}/merge`).set(owner.auth).send({ mergeMethod: 'merge' });
    const res = await view(number);
    expect(res.status).toBe(200);
    expect(res.headers['x-merge-cache']).toBeUndefined();
  });
});

describe('LruCache', () => {
  it('counts hits and misses', () => {
    const cache = new LruCache<number>(10, 1000);
    expect(cache.get('a')).toBeUndefined();
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('a')).toBe(1);
    expect(cache.stats()).toEqual({ hits: 2, misses: 1, hitRate: 0.667, size: 1, evictions: 0 });
    cache.resetStats();
    expect(cache.stats()).toMatchObject({ hits: 0, misses: 0, hitRate: 0, size: 1 });
  });

  it('expires entries after the time to live', () => {
    let now = 0;
    const cache = new LruCache<string>(10, 100, () => now);
    cache.set('k', 'v');
    now = 99;
    expect(cache.get('k')).toBe('v');
    now = 100;
    expect(cache.get('k')).toBeUndefined();
    expect(cache.stats().size).toBe(0);
  });

  it('drops the least recently used entry when full', () => {
    const cache = new LruCache<number>(2, 1000);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // a is now more recent than b
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
    expect(cache.stats().evictions).toBe(1);
  });
});
