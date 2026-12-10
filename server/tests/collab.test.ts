import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, addCollaborator, TestUser } from './helpers';
import { lineContext } from '../src/controllers/pullrequest.controller';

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
});

describe('labels', () => {
  it('counts open issues, edits, and deletes a label everywhere it was used', async () => {
    const label = (await api().post(`${repo.path}/issues/labels`).set(owner.auth).send({ name: 'bug', color: '#d73a4a' })).body.data.label;
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'Broken', labels: [label._id] });

    const list = await api().get(`${repo.path}/issues/labels`);
    expect(list.body.data.labels[0]).toMatchObject({ name: 'bug', openIssues: 1 });

    const edited = await api().patch(`${repo.path}/issues/labels/${label._id}`).set(owner.auth).send({ name: 'defect', color: '00ff00' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.label).toMatchObject({ name: 'defect', color: '00ff00' });

    expect((await api().delete(`${repo.path}/issues/labels/${label._id}`).set(owner.auth)).status).toBe(200);
    const issue = (await api().get(`${repo.path}/issues/1`)).body.data.issue;
    expect(issue.labels).toEqual([]);
  });

  it('needs write access and rejects duplicate names', async () => {
    const reader = await createUser();
    await addCollaborator(repo.id, reader, 'read');
    const a = (await api().post(`${repo.path}/issues/labels`).set(owner.auth).send({ name: 'a', color: '111111' })).body.data.label;
    await api().post(`${repo.path}/issues/labels`).set(owner.auth).send({ name: 'b', color: '222222' });
    expect((await api().patch(`${repo.path}/issues/labels/${a._id}`).set(reader.auth).send({ name: 'x' })).status).toBe(403);
    expect((await api().patch(`${repo.path}/issues/labels/${a._id}`).set(owner.auth).send({ name: 'b' })).status).toBe(409);
  });
});

describe('milestones', () => {
  it('counts issues live, closes, clears the due date, and deletes without losing issues', async () => {
    const m = (await api().post(`${repo.path}/issues/milestones`).set(owner.auth).send({ title: 'v1', dueDate: '2027-01-31' })).body.data.milestone;
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'One', milestone: m._id });
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'Two', milestone: m._id });
    await api().post(`${repo.path}/issues/2/state`).set(owner.auth).send({ state: 'closed' });

    const list = (await api().get(`${repo.path}/issues/milestones`)).body.data.milestones;
    expect(list[0]).toMatchObject({ title: 'v1', openIssues: 1, closedIssues: 1 });
    const issues = (await api().get(`${repo.path}/issues`)).body.data.issues;
    expect(issues[0].milestone).toMatchObject({ title: 'v1', number: m.number });

    const closed = await api().patch(`${repo.path}/issues/milestones/${m.number}`).set(owner.auth).send({ state: 'closed', dueDate: null });
    expect(closed.body.data.milestone.state).toBe('closed');
    expect(closed.body.data.milestone.dueDate).toBeUndefined();
    expect((await api().get(`${repo.path}/issues/milestones`).query({ state: 'open' })).body.data.milestones).toHaveLength(0);

    expect((await api().delete(`${repo.path}/issues/milestones/${m.number}`).set(owner.auth)).status).toBe(200);
    const issue = (await api().get(`${repo.path}/issues/1`)).body.data.issue;
    expect(issue.title).toBe('One');
    expect(issue.milestone ?? null).toBeNull();
    expect((await api().delete(`${repo.path}/issues/milestones/${m.number}`).set(owner.auth)).status).toBe(404);
  });
});

describe('branches', () => {
  it('lists branches with their latest commit and open pull request, default first', async () => {
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    await write('a.txt', 'a\n', 'feature');
    await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Feature', head: 'feature', base: 'main' });

    const res = await api().get(`${repo.path}/branches`);
    expect(res.status).toBe(200);
    const [main, feature] = res.body.data.branches;
    expect(main).toMatchObject({ name: 'main', isDefault: true, pullRequest: null });
    expect(feature).toMatchObject({ name: 'feature', isDefault: false, pullRequest: { number: 1, base: 'main' } });
    expect(feature.commit.message).toBe('Edit a.txt');
    expect(feature.commit.author.user.username).toBe('owner');
  });

  it('refuses to delete a branch with an open pull request until it is closed', async () => {
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    await write('a.txt', 'a\n', 'feature');
    await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Feature', head: 'feature', base: 'main' });

    const blocked = await api().delete(`${repo.path}/branches/feature`).set(owner.auth);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/#1/);

    await api().post(`${repo.path}/pulls/1/state`).set(owner.auth).send({ state: 'closed' });
    expect((await api().delete(`${repo.path}/branches/feature`).set(owner.auth)).status).toBe(200);
  });
});

describe('line comments on pull requests', () => {
  beforeEach(async () => {
    await write('notes.txt', 'one\ntwo\nthree\n');
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature' });
    await write('notes.txt', 'one\nTWO\nthree\n', 'feature');
    await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Shout', head: 'feature', base: 'main' });
  });

  it('anchors a comment to a changed line and keeps its context', async () => {
    const res = await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth)
      .send({ body: 'Why caps?', path: 'notes.txt', line: 2, side: 'RIGHT' });
    expect(res.status).toBe(201);
    expect(res.body.data.comment).toMatchObject({ path: 'notes.txt', line: 2, side: 'RIGHT' });
    expect(res.body.data.comment.diffHunk.split('\n').at(-1)).toBe('+TWO');

    const left = await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth)
      .send({ body: 'Old line', path: 'notes.txt', line: 2, side: 'LEFT' });
    expect(left.body.data.comment.diffHunk.split('\n').at(-1)).toBe('-two');
  });

  it('rejects lines outside the diff and half-specified anchors', async () => {
    const outside = await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth)
      .send({ body: 'Nope', path: 'notes.txt', line: 40, side: 'RIGHT' });
    expect(outside.status).toBe(422);
    const noFile = await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth)
      .send({ body: 'Nope', path: 'missing.txt', line: 1 });
    expect(noFile.status).toBe(422);
    const half = await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth).send({ body: 'Nope', path: 'notes.txt' });
    expect(half.status).toBe(422);
  });

  it('threads replies onto the first comment of a line', async () => {
    const first = (await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth)
      .send({ body: 'Q', path: 'notes.txt', line: 2, side: 'RIGHT' })).body.data.comment;
    const reply = (await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth).send({ body: 'A', replyTo: first._id })).body.data.comment;
    const again = (await api().post(`${repo.path}/pulls/1/comments`).set(owner.auth).send({ body: 'B', replyTo: reply._id })).body.data.comment;
    expect(reply).toMatchObject({ path: 'notes.txt', line: 2, side: 'RIGHT', replyTo: first._id });
    expect(again.replyTo).toBe(first._id);
  });

  it('finds lines by side across hunks', () => {
    const hunks = [{ oldStart: 10, oldLines: 2, newStart: 10, newLines: 2, lines: [[' ', 'a'], ['-', 'b'], ['+', 'B']] as [' ' | '+' | '-', string][] }];
    expect(lineContext(hunks, 'LEFT', 11)).toBe(' a\n-b');
    expect(lineContext(hunks, 'RIGHT', 11)).toBe(' a\n-b\n+B');
    expect(lineContext(hunks, 'RIGHT', 12)).toBeNull();
  });
});

describe('activity', () => {
  it('records what happens in a repository, newest first', async () => {
    await write('a.txt', 'a\n');
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'First issue' });
    const res = await api().get(`${repo.path}/activity`);
    expect(res.status).toBe(200);
    const types = res.body.data.events.map((e: { type: string }) => e.type);
    expect(types).toEqual(['issue_opened', 'push', 'repo_created']);
    expect(res.body.data.events[0]).toMatchObject({ payload: { number: 1, title: 'First issue' }, actor: { username: 'owner' } });
    expect(res.body.data.hasMore).toBe(false);
  });

  it('hides private repositories from people who cannot see them', async () => {
    const secret = await createRepo(owner, { name: 'secret', isPrivate: true });
    await api().post(`${secret.path}/issues`).set(owner.auth).send({ title: 'Hidden' });

    const anon = (await api().get('/api/users/owner/activity')).body.data.events;
    expect(anon.every((e: { repository: { fullName: string } }) => e.repository.fullName === 'owner/project')).toBe(true);
    const self = (await api().get('/api/users/owner/activity').set(owner.auth)).body.data.events;
    expect(self.some((e: { repository: { fullName: string } }) => e.repository.fullName === 'owner/secret')).toBe(true);
    expect((await api().get(`${secret.path}/activity`)).status).toBe(404);
  });

  it('builds a dashboard feed from people you follow and your repositories, without your own actions', async () => {
    const friend = await createUser({ username: 'friend' });
    await api().post('/api/users/friend/follow').set(owner.auth);
    await createRepo(friend, { name: 'garden' });
    await api().post(`${repo.path}/issues`).set(friend.auth).send({ title: 'Typo in README' });

    const feed = (await api().get('/api/users/me/feed').set(owner.auth)).body.data.events;
    const lines = feed.map((e: { type: string; repository: { fullName: string } }) => `${e.type} ${e.repository.fullName}`);
    expect(lines).toEqual(['issue_opened owner/project', 'repo_created friend/garden']);
    expect((await api().get('/api/users/me/feed')).status).toBe(401);
  });
});
