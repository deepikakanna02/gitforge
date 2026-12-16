import mongoose from 'mongoose';
import { connectTestDb, disconnectTestDb } from './helpers';
import { Commit } from '../src/models/Commit.model';
import { Issue } from '../src/models/Issue.model';
import { PullRequest } from '../src/models/PullRequest.model';

/**
 * The list pages read one page of a repository's commits, issues or pull requests, newest first.
 * These checks make sure MongoDB serves each of those queries from a compound index that covers
 * both the filter and the sort, so it never sorts a whole branch or repository in memory.
 */

type Plan = { stage: string; indexName?: string; inputStage?: Plan; inputStages?: Plan[]; queryPlan?: Plan };

function stagesOf(plan: Plan): { stage: string; indexName?: string }[] {
  const out: { stage: string; indexName?: string }[] = [];
  const walk = (s?: Plan) => {
    if (!s) return;
    out.push({ stage: s.stage, indexName: s.indexName });
    walk(s.inputStage);
    s.inputStages?.forEach(walk);
  };
  walk(plan.queryPlan ?? plan);
  return out;
}

async function explain(model: mongoose.Model<never>, filter: object, sort: Record<string, 1 | -1>, skip = 0) {
  const e = (await model.collection.find(filter).sort(sort).skip(skip).limit(30).explain('executionStats')) as unknown as {
    queryPlanner: { winningPlan: Plan };
    executionStats: { nReturned: number; totalDocsExamined: number };
  };
  const stages = stagesOf(e.queryPlanner.winningPlan);
  return {
    index: stages.find((s) => s.indexName)?.indexName,
    sortsInMemory: stages.some((s) => s.stage.startsWith('SORT')),
    returned: e.executionStats.nReturned,
    docsExamined: e.executionStats.totalDocsExamined,
  };
}

const repoA = new mongoose.Types.ObjectId();
const repoB = new mongoose.Types.ObjectId();
const at = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 60_000);

beforeAll(async () => {
  await connectTestDb();
  const commits = [];
  for (const repository of [repoA, repoB]) {
    for (let i = 0; i < 300; i++) {
      const branch = i % 5 === 0 ? 'feature' : 'main';
      commits.push({ repository, branch, sha: new mongoose.Types.ObjectId().toHexString().padEnd(40, '0'), message: `c${i}`, createdAt: at(i), updatedAt: at(i) });
    }
  }
  await Commit.collection.insertMany(commits);

  const items = (kind: 'issue' | 'pull') => {
    const docs = [];
    for (const repository of [repoA, repoB]) {
      for (let i = 0; i < 300; i++) {
        const states = kind === 'issue' ? ['open', 'closed', 'closed'] : ['open', 'closed', 'merged'];
        docs.push({ repository, number: i + 1, title: `${kind} ${i}`, body: '', state: states[i % 3], createdAt: at(i), updatedAt: at(i) });
      }
    }
    return docs;
  };
  await Issue.collection.insertMany(items('issue'));
  await PullRequest.collection.insertMany(items('pull'));
});

afterAll(disconnectTestDb);

describe('compound indexes for the list pages', () => {
  it('are declared on the models', () => {
    const keys = (model: mongoose.Model<never>) => model.schema.indexes().map(([fields]) => JSON.stringify(fields));
    expect(keys(Commit as never)).toContain(JSON.stringify({ repository: 1, branch: 1, createdAt: -1, _id: -1 }));
    expect(keys(Issue as never)).toContain(JSON.stringify({ repository: 1, state: 1, createdAt: -1 }));
    expect(keys(PullRequest as never)).toContain(JSON.stringify({ repository: 1, state: 1, createdAt: -1 }));
  });

  it('commit history reads one page from the index, without sorting the branch in memory', async () => {
    for (const skip of [0, 60]) {
      const r = await explain(Commit as never, { repository: repoA, branch: 'main' }, { createdAt: -1, _id: -1 }, skip);
      expect(r.index).toBe('repository_1_branch_1_createdAt_-1__id_-1');
      expect(r.sortsInMemory).toBe(false);
      expect(r.returned).toBe(30);
      expect(r.docsExamined).toBe(30);
    }
  });

  it.each(['open', 'closed'])('issue list (%s) uses the repository + state + date index', async (state) => {
    const r = await explain(Issue as never, { repository: repoA, state }, { createdAt: -1 });
    expect(r.index).toBe('repository_1_state_1_createdAt_-1');
    expect(r.sortsInMemory).toBe(false);
    expect(r.docsExamined).toBe(30);
  });

  it.each(['open', 'closed', 'merged'])('pull request list (%s) uses the repository + state + date index', async (state) => {
    const r = await explain(PullRequest as never, { repository: repoA, state }, { createdAt: -1 });
    expect(r.index).toBe('repository_1_state_1_createdAt_-1');
    expect(r.sortsInMemory).toBe(false);
    expect(r.docsExamined).toBe(30);
  });

  it('returns the newest entries first, from the right repository only', async () => {
    const page = await Commit.find({ repository: repoB, branch: 'main' }).sort({ createdAt: -1, _id: -1 }).limit(3).lean();
    expect(page.map((c) => c.message)).toEqual(['c299', 'c298', 'c297']);
    expect(page.every((c) => c.repository.equals(repoB))).toBe(true);
  });
});
