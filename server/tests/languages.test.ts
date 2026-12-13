import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, TestUser } from './helpers';
import { Repository } from '../src/models/Repository.model';
import { backfillLanguages, detectLanguage } from '../src/services/languages.service';

beforeAll(connectTestDb);
afterAll(disconnectTestDb);

let owner: TestUser;
let repo: { id: string; fullName: string; path: string };

const write = (path: string, content: string, branch = 'main') =>
  api().post(`${repo.path}/files`).set(owner.auth).send({ path, content, message: `Add ${path}`, branch });
const languages = async () => {
  const r = (await api().get(repo.path)).body.data.repository;
  return { language: r.language, languages: r.languages };
};

beforeEach(async () => {
  await clearTestDb();
  owner = await createUser();
  repo = await createRepo(owner, { name: 'project' });
});

describe('repository languages', () => {
  it('follow the code on the default branch, not just the starter README', async () => {
    expect(await languages()).toEqual({ language: 'Markdown', languages: { Markdown: 100 } });

    expect((await write('src/app.ts', 'x'.repeat(300))).status).toBe(201);
    expect((await write('src/style.css', 'y'.repeat(100))).status).toBe(201);
    expect((await write('package.json', '{"name":"project"}')).status).toBe(201);
    // Docs and data don't count once there's code.
    expect(await languages()).toEqual({ language: 'TypeScript', languages: { TypeScript: 75, CSS: 25 } });

    await api().delete(`${repo.path}/files`).set(owner.auth).send({ path: 'src/app.ts', message: 'Remove app', branch: 'main' });
    expect((await languages()).language).toBe('CSS');
  });

  it('ignore other branches until they are merged', async () => {
    await api().post(`${repo.path}/branches`).set(owner.auth).send({ branchName: 'feature', fromBranch: 'main' });
    await write('main.py', 'print("hi")\n'.repeat(20), 'feature');
    expect((await languages()).language).toBe('Markdown');

    const pr = await api().post(`${repo.path}/pulls`).set(owner.auth).send({ title: 'Add Python', head: 'feature', base: 'main' });
    expect((await api().post(`${repo.path}/pulls/${pr.body.data.pullRequest.number}/merge`).set(owner.auth).send({})).status).toBe(200);
    expect(await languages()).toEqual({ language: 'Python', languages: { Python: 100 } });
  });

  it('are worked out again for repositories from before they were kept up to date', async () => {
    await write('lib.go', 'package lib\n');
    await Repository.updateOne({ _id: repo.id }, { $set: { language: 'Markdown', languages: { Markdown: 100 } }, $unset: { languagesComputedAt: 1 } });
    await backfillLanguages();
    expect((await languages()).language).toBe('Go');
  });

  it('detects languages from file names', () => {
    expect(detectLanguage('App.TSX')).toBe('TypeScript');
    expect(detectLanguage('Dockerfile')).toBe('Dockerfile');
    expect(detectLanguage('notes')).toBe('Text');
  });
});
