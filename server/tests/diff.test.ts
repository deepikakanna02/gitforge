import { diffLines, diffStats } from '../src/utils/diff';

describe('diffLines', () => {
  it('reports no changes for identical text', () => {
    expect(diffStats('a\nb\nc\n', 'a\nb\nc\n')).toEqual({ additions: 0, deletions: 0 });
  });

  it('counts a modified line as one deletion and one addition', () => {
    expect(diffStats('a\nb\nc\n', 'a\nB\nc\n')).toEqual({ additions: 1, deletions: 1 });
  });

  it('handles pure additions and deletions', () => {
    expect(diffStats('', 'x\ny\n')).toEqual({ additions: 2, deletions: 0 });
    expect(diffStats('x\ny\n', '')).toEqual({ additions: 0, deletions: 2 });
  });

  it('is not fooled by equal line counts (old implementation reported 0/0)', () => {
    expect(diffStats('one\ntwo\n', 'three\nfour\n')).toEqual({ additions: 2, deletions: 2 });
  });

  it('produces an edit script that rebuilds both sides', () => {
    const before = 'a\nb\nc\nd\ne';
    const after = 'a\nc\nd\nx\ne\nf';
    const ops = diffLines(before, after);
    expect(ops.filter((o) => o.type !== 'add').map((o) => o.line).join('\n')).toBe(before);
    expect(ops.filter((o) => o.type !== 'del').map((o) => o.line).join('\n')).toBe(after);
  });
});
