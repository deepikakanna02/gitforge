import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, TestUser } from './helpers';
import { Repository } from '../src/models/Repository.model';
import { Notification } from '../src/models/Notification.model';
import { resolveRepoRole } from '../src/services/permission.service';
import { User } from '../src/models/User.model';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let member: TestUser;
let outsider: TestUser;

async function createOrg(by: TestUser, name: string) {
  const res = await api().post('/api/orgs').set(by.auth).send({ name, displayName: 'Acme Inc' });
  expect(res.status).toBe(201);
  return res.body.data.organization;
}

async function orgRepo(by: TestUser, org: string, name: string, isPrivate = true) {
  const res = await api().post('/api/repositories').set(by.auth).send({ name, owner: org, isPrivate, initWithReadme: true });
  if (res.status !== 201) throw new Error(`orgRepo failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.repository;
}

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser();
  member = await createUser();
  outsider = await createUser();
  await createOrg(owner, 'acme');
  const add = await api().put(`/api/orgs/acme/members/${member.username}`).set(owner.auth).send({ role: 'member' });
  expect(add.status).toBe(201);
});

describe('names', () => {
  it('users and organizations share one namespace', async () => {
    expect((await api().post('/api/orgs').set(owner.auth).send({ name: member.username })).status).toBe(409);
    expect((await api().post('/api/orgs').set(owner.auth).send({ name: 'ACME' })).status).toBe(409);
    expect((await api().post('/api/orgs').set(owner.auth).send({ name: 'explore' })).status).toBe(409);
    const signup = await api().post('/api/auth/register').send({ username: 'acme', email: 'a@example.test', password: 'Password123' });
    expect(signup.status).toBe(409);
  });

  it('rejects malformed names', async () => {
    expect((await api().post('/api/orgs').set(owner.auth).send({ name: '-bad' })).status).toBe(422);
    expect((await api().post('/api/orgs').set(owner.auth).send({ name: 'a b' })).status).toBe(422);
  });
});

describe('profile and membership', () => {
  it('shows the organization, with settings only to owners', async () => {
    const anon = await api().get('/api/orgs/acme');
    expect(anon.status).toBe(200);
    expect(anon.body.data.organization).toMatchObject({ name: 'acme', displayName: 'Acme Inc', membersCount: 2, viewerRole: null });
    expect(anon.body.data.organization.defaultRepoPermission).toBeUndefined();
    const own = await api().get('/api/orgs/acme').set(owner.auth);
    expect(own.body.data.organization).toMatchObject({ viewerRole: 'owner', defaultRepoPermission: 'read' });
    const people = await api().get('/api/orgs/acme/members');
    expect(people.body.data.members.map((m: { role: string }) => m.role)).toEqual(['owner', 'member']);
  });

  it('tells people when they are added', async () => {
    const n = await Notification.findOne({ recipient: member.id, type: 'organization' });
    expect(n?.link).toBe('/acme');
  });

  it('only owners manage settings and members', async () => {
    expect((await api().patch('/api/orgs/acme').set(member.auth).send({ description: 'x' })).status).toBe(403);
    expect((await api().put(`/api/orgs/acme/members/${outsider.username}`).set(member.auth).send({ role: 'member' })).status).toBe(403);
    expect((await api().delete(`/api/orgs/acme/members/${owner.username}`).set(member.auth)).status).toBe(403);
    const ok = await api().patch('/api/orgs/acme').set(owner.auth).send({ description: 'Rockets', website: 'https://acme.test' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.organization.description).toBe('Rockets');
    expect((await api().patch('/api/orgs/acme').set(owner.auth).send({ plan: 'enterprise' })).status).toBe(422);
  });

  it('always keeps at least one owner', async () => {
    expect((await api().put(`/api/orgs/acme/members/${owner.username}`).set(owner.auth).send({ role: 'member' })).status).toBe(409);
    expect((await api().delete(`/api/orgs/acme/members/${owner.username}`).set(owner.auth)).status).toBe(409);
    await api().put(`/api/orgs/acme/members/${member.username}`).set(owner.auth).send({ role: 'owner' }).expect(200);
    await api().delete(`/api/orgs/acme/members/${owner.username}`).set(owner.auth).expect(200);
    const people = await api().get('/api/orgs/acme/members');
    expect(people.body.data.members).toHaveLength(1);
  });

  it('members can leave', async () => {
    await api().delete(`/api/orgs/acme/members/${member.username}`).set(member.auth).expect(200);
    expect((await api().get('/api/orgs').set(member.auth)).body.data.organizations).toEqual([]);
  });

  it('lists a user’s organizations', async () => {
    const res = await api().get(`/api/users/${member.username}/organizations`);
    expect(res.body.data.organizations).toEqual([expect.objectContaining({ name: 'acme', role: 'member' })]);
    const mine = await api().get('/api/orgs').set(member.auth);
    expect(mine.body.data.organizations[0]).toMatchObject({ name: 'acme', canCreateRepos: true });
  });
});

describe('repositories', () => {
  it('creates repositories under the organization', async () => {
    const repo = await orgRepo(member, 'acme', 'rocket');
    expect(repo.fullName).toBe('acme/rocket');
    expect(repo.owner.username).toBe('acme');
    expect((await api().post('/api/repositories').set(outsider.auth).send({ name: 'x', owner: 'acme' })).status).toBe(403);
    expect((await api().post('/api/repositories').set(owner.auth).send({ name: 'rocket', owner: 'acme' })).status).toBe(409);
    await api().patch('/api/orgs/acme').set(owner.auth).send({ membersCanCreateRepos: false }).expect(200);
    expect((await api().post('/api/repositories').set(member.auth).send({ name: 'y', owner: 'acme' })).status).toBe(403);
  });

  it('gives owners and members the right access to private repositories', async () => {
    await orgRepo(owner, 'acme', 'secret');
    const path = '/api/repositories/acme/secret';
    expect((await api().get(path)).status).toBe(404);
    expect((await api().get(path).set(outsider.auth)).status).toBe(404);
    expect((await api().get(path).set(member.auth)).status).toBe(200);

    const file = { path: 'a.txt', content: 'hi', message: 'Add a', branch: 'main' };
    expect((await api().post(`${path}/files`).set(member.auth).send(file)).status).toBe(403); // default is read
    expect((await api().patch(`${path}/settings`).set(owner.auth).send({ description: 'd' })).status).toBe(200);

    await api().patch('/api/orgs/acme').set(owner.auth).send({ defaultRepoPermission: 'write' }).expect(200);
    expect((await api().post(`${path}/files`).set(member.auth).send(file)).status).toBe(201);
    expect((await api().delete(path).set(member.auth)).status).toBe(403);

    await api().patch('/api/orgs/acme').set(owner.auth).send({ defaultRepoPermission: 'none' }).expect(200);
    expect((await api().get(path).set(member.auth)).status).toBe(404);
  });

  it('a collaborator role can raise a member above the default', async () => {
    const repo = await orgRepo(owner, 'acme', 'tools');
    await Repository.updateOne({ _id: repo._id }, { $push: { collaborators: { user: member.id, permission: 'admin' } } });
    const doc = await Repository.findById(repo._id);
    const u = await User.findById(member.id);
    expect(await resolveRepoRole(doc!, u)).toBe('admin');
  });

  it('shows private repositories only to people who can see them', async () => {
    await orgRepo(owner, 'acme', 'public-one', false);
    await orgRepo(owner, 'acme', 'hidden-one', true);
    const names = async (as?: TestUser) => {
      const req = api().get('/api/orgs/acme/repositories');
      const res = as ? await req.set(as.auth) : await req;
      return res.body.data.repositories.map((r: { name: string }) => r.name).sort();
    };
    expect(await names()).toEqual(['public-one']);
    expect(await names(outsider)).toEqual(['public-one']);
    expect(await names(member)).toEqual(['hidden-one', 'public-one']);
    expect((await api().get('/api/orgs/acme')).body.data.organization.repositoriesCount).toBe(1);

    const dash = await api().get('/api/users/me/dashboard').set(member.auth);
    expect(dash.body.data.myRepositories.map((r: { name: string }) => r.name)).toContain('hidden-one');

    // Issue search covers private repositories the viewer can see, organizations' included.
    await api().post('/api/repositories/acme/hidden-one/issues').set(owner.auth).send({ title: 'Zebra launch' }).expect(201);
    const search = async (as: TestUser) =>
      JSON.stringify((await api().get('/api/search').query({ q: 'zebra', type: 'issues' }).set(as.auth)).body.data.results);
    expect(await search(member)).toContain('Zebra launch');
    expect(await search(outsider)).not.toContain('Zebra launch');
  });

  it('notifies the organization’s owners about new issues', async () => {
    await orgRepo(owner, 'acme', 'tracker', false);
    await api().post('/api/repositories/acme/tracker/issues').set(outsider.auth).send({ title: 'Broken' }).expect(201);
    expect(await Notification.countDocuments({ recipient: owner.id, type: 'issue' })).toBe(1);
    expect(await Notification.countDocuments({ recipient: member.id, type: 'issue' })).toBe(0);
  });

  it('cannot delete an organization that still owns repositories', async () => {
    await orgRepo(owner, 'acme', 'keep');
    expect((await api().delete('/api/orgs/acme').set(owner.auth)).status).toBe(409);
    await api().delete('/api/repositories/acme/keep').set(owner.auth).expect(200);
    expect((await api().delete('/api/orgs/acme').set(member.auth)).status).toBe(403);
    await api().delete('/api/orgs/acme').set(owner.auth).expect(200);
    expect((await api().get('/api/orgs/acme')).status).toBe(404);
  });
});

describe('transfer', () => {
  it('moves a repository into an organization and back', async () => {
    await api().post('/api/repositories').set(member.auth).send({ name: 'lib', initWithReadme: true }).expect(201);
    const into = await api().post(`/api/repositories/${member.username}/lib/transfer`).set(member.auth).send({ newOwner: 'acme' });
    expect(into.status).toBe(200);
    expect(into.body.data.repository.fullName).toBe('acme/lib');
    expect((await api().get(`/api/repositories/${member.username}/lib`).set(member.auth)).status).toBe(404);
    const files = await api().get('/api/repositories/acme/lib/files').set(member.auth);
    expect(files.status).toBe(200);

    // The member no longer owns it, so only the organization's owner can move it again.
    expect((await api().post('/api/repositories/acme/lib/transfer').set(member.auth).send({ newOwner: member.username })).status).toBe(403);
    const back = await api().post('/api/repositories/acme/lib/transfer').set(owner.auth).send({ newOwner: owner.username });
    expect(back.body.data.repository.fullName).toBe(`${owner.username}/lib`);
  });

  it('refuses targets you cannot use and names that are taken', async () => {
    await api().post('/api/repositories').set(owner.auth).send({ name: 'dup' }).expect(201);
    await orgRepo(owner, 'acme', 'dup');
    expect((await api().post(`/api/repositories/${owner.username}/dup/transfer`).set(owner.auth).send({ newOwner: 'acme' })).status).toBe(409);
    expect((await api().post(`/api/repositories/${owner.username}/dup/transfer`).set(owner.auth).send({ newOwner: outsider.username })).status).toBe(400);
    expect((await api().post(`/api/repositories/${owner.username}/dup/transfer`).set(outsider.auth).send({ newOwner: outsider.username })).status).toBe(403);
  });
});
