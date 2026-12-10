import { describe, it, expect } from 'vitest';
import { splitRef, refUrl } from '../ref';

describe('splitRef', () => {
  it('uses the default branch for an empty splat', () => {
    expect(splitRef('', ['main'], 'main')).toEqual({ branch: 'main', path: '' });
  });
  it('matches branch names that contain slashes', () => {
    expect(splitRef('feature/login/src/app.ts', ['main', 'feature/login'])).toEqual({ branch: 'feature/login', path: 'src/app.ts' });
  });
  it('prefers the longest matching branch', () => {
    expect(splitRef('a/b/c', ['a', 'a/b'])).toEqual({ branch: 'a/b', path: 'c' });
  });
  it('does not match a branch that is only a name prefix', () => {
    expect(splitRef('mainline/x', ['main'])).toEqual({ branch: 'mainline', path: 'x' });
  });
  it('falls back to the first segment before branches load', () => {
    expect(splitRef('dev/docs/readme.md', undefined)).toEqual({ branch: 'dev', path: 'docs/readme.md' });
  });
});

describe('refUrl', () => {
  it('encodes segments but keeps slashes', () => {
    expect(refUrl('o', 'r', 'blob', 'feature/x', 'a b/c#d.ts')).toBe('/o/r/blob/feature/x/a%20b/c%23d.ts');
  });
});
