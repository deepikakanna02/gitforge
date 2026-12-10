import { diffLines, diffStats, filePatch } from '../src/utils/diff';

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

describe('buildHunks / filePatch', () => {
  const lines = (n: number, prefix = 'line') => Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`).join('\n') + '\n';

  it('wraps one change in three lines of context with correct line numbers', () => {
    const before = lines(10);
    const after = before.replace('line 5\n', 'LINE FIVE\n');
    const { hunks, additions, deletions } = filePatch(before, after);
    expect({ additions, deletions }).toEqual({ additions: 1, deletions: 1 });
    expect(hunks).toHaveLength(1);
    expect(hunks![0]).toMatchObject({ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7 });
    expect(hunks![0].lines.map(([k]) => k).join('')).toBe('   -+   ');
  });

  it('splits distant changes into separate hunks and joins near ones', () => {
    const before = lines(40);
    const far = before.replace('line 3\n', 'x\n').replace('line 30\n', 'y\n');
    expect(filePatch(before, far).hunks).toHaveLength(2);
    const near = before.replace('line 3\n', 'x\n').replace('line 8\n', 'y\n');
    expect(filePatch(before, near).hunks).toHaveLength(1);
  });

  it('numbers an added file from line 1 and a deleted file against an empty side', () => {
    const added = filePatch('', 'a\nb\n').hunks![0];
    expect(added).toMatchObject({ oldStart: 0, oldLines: 0, newStart: 1, newLines: 2 });
    const deleted = filePatch('a\nb\n', '').hunks![0];
    expect(deleted).toMatchObject({ oldStart: 1, oldLines: 2, newStart: 0, newLines: 0 });
  });

  it('rebuilds both sides from the hunks of a small file', () => {
    const before = 'a\nb\nc\n';
    const after = 'a\nB\nc\nd\n';
    const [h] = filePatch(before, after).hunks!;
    expect(h.lines.filter(([k]) => k !== '+').map(([, t]) => t).join('\n') + '\n').toBe(before);
    expect(h.lines.filter(([k]) => k !== '-').map(([, t]) => t).join('\n') + '\n').toBe(after);
  });

  it('keeps counts but omits hunks for oversized or binary content', () => {
    const big = lines(6000);
    const res = filePatch('', big);
    expect(res).toMatchObject({ additions: 6000, deletions: 0, omitted: 'too_large' });
    expect(res.hunks).toBeUndefined();
    expect(filePatch('x', 'y', { binary: true })).toEqual({ additions: 0, deletions: 0, omitted: 'binary' });
  });
});
