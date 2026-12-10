/**
 * Line diff (Myers' O(ND) algorithm) used for commit stats and, later, diff views.
 */
export type DiffOp = { type: 'equal' | 'add' | 'del'; line: string };

const splitLines = (text: string): string[] => {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/** Above this many edits we stop and report a coarse result instead of a precise script. */
const MAX_EDIT_DISTANCE = 4000;

export function diffLines(before: string, after: string): DiffOp[] {
  const a = splitLines(before);
  const b = splitLines(after);
  const n = a.length;
  const m = b.length;
  const max = n + m;
  if (max === 0) return [];

  const offset = max;
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  let found = false;

  for (let d = 0; d <= Math.min(max, MAX_EDIT_DISTANCE); d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        break;
      }
    }
    if (found) {
      trace.push(v.slice());
      break;
    }
  }

  if (!found) {
    // Too different to diff precisely: treat as full replacement.
    return [...a.map((line) => ({ type: 'del' as const, line })), ...b.map((line) => ({ type: 'add' as const, line }))];
  }

  // Backtrack
  const ops: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 2; d >= 0; d--) {
    const vd = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && vd[offset + k - 1] < vd[offset + k + 1]) ? k + 1 : k - 1;
    const prevX = vd[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: 'equal', line: a[x - 1] });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === prevX) ops.push({ type: 'add', line: b[y - 1] });
      else ops.push({ type: 'del', line: a[x - 1] });
    }
    x = prevX;
    y = prevY;
  }
  return ops.reverse();
}

export function diffStats(before: string, after: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const op of diffLines(before, after)) {
    if (op.type === 'add') additions++;
    else if (op.type === 'del') deletions++;
  }
  return { additions, deletions };
}

// ─── Hunks: what the "Files changed" and commit views render ────────────────

/** One line of a hunk: ' ' context, '+' added, '-' removed. */
export type HunkLine = [kind: ' ' | '+' | '-', text: string];

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: HunkLine[];
}

export interface FilePatch {
  additions: number;
  deletions: number;
  /** Omitted when the change is too large to show, or the file is binary. */
  hunks?: Hunk[];
  omitted?: 'too_large' | 'binary';
}

/** Above these sizes a patch is not built or stored: the counts are still reported. */
export const PATCH_LIMITS = { maxInputBytes: 1_000_000, maxHunkLines: 5000, maxHunkBytes: 400_000 };

/** Group a line diff into hunks with `context` unchanged lines around each change. */
export function buildHunks(ops: DiffOp[], context = 3): Hunk[] {
  const hunks: Hunk[] = [];
  // Positions (1-based) of each op in the old and new files.
  let oldNo = 1;
  let newNo = 1;
  const pos = ops.map((op) => {
    const p = { op, oldNo, newNo };
    if (op.type !== 'add') oldNo++;
    if (op.type !== 'del') newNo++;
    return p;
  });

  let i = 0;
  while (i < pos.length) {
    if (pos[i].op.type === 'equal') { i++; continue; }
    // Start a hunk `context` lines before the first change.
    let start = Math.max(0, i - context);
    while (start > 0 && pos[start - 1].op.type !== 'equal') start--;
    let end = i;
    // Extend while changes are within 2*context of each other.
    for (;;) {
      while (end < pos.length && pos[end].op.type !== 'equal') end++;
      let gap = end;
      while (gap < pos.length && pos[gap].op.type === 'equal' && gap - end < context * 2) gap++;
      if (gap < pos.length && pos[gap].op.type !== 'equal') { end = gap; continue; }
      end = Math.min(pos.length, end + context);
      break;
    }
    const slice = pos.slice(start, end);
    const lines: HunkLine[] = slice.map(({ op }) => [op.type === 'equal' ? ' ' : op.type === 'add' ? '+' : '-', op.line]);
    const oldLines = slice.filter((p) => p.op.type !== 'add').length;
    const newLines = slice.filter((p) => p.op.type !== 'del').length;
    hunks.push({
      oldStart: oldLines ? slice.find((p) => p.op.type !== 'add')!.oldNo : Math.max(0, slice[0].oldNo - 1),
      oldLines,
      newStart: newLines ? slice.find((p) => p.op.type !== 'del')!.newNo : Math.max(0, slice[0].newNo - 1),
      newLines,
      lines,
    });
    i = end;
  }
  return hunks;
}

/** Counts plus hunks for one file, within the size limits. */
export function filePatch(before: string, after: string, opts: { binary?: boolean } = {}): FilePatch {
  if (opts.binary) return { additions: 0, deletions: 0, omitted: 'binary' };
  if (before.length + after.length > PATCH_LIMITS.maxInputBytes) {
    return { ...diffStats(before, after), omitted: 'too_large' };
  }
  const ops = diffLines(before, after);
  let additions = 0;
  let deletions = 0;
  for (const op of ops) {
    if (op.type === 'add') additions++;
    else if (op.type === 'del') deletions++;
  }
  const hunks = buildHunks(ops);
  let lineCount = 0;
  let bytes = 0;
  for (const h of hunks) for (const [, text] of h.lines) { lineCount++; bytes += text.length + 2; }
  if (lineCount > PATCH_LIMITS.maxHunkLines || bytes > PATCH_LIMITS.maxHunkBytes) {
    return { additions, deletions, omitted: 'too_large' };
  }
  return { additions, deletions, hunks };
}
