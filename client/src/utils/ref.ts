/**
 * Split a "<branch>/<path>" URL splat into branch and path.
 *
 * Branch names may contain "/" (feature/login), so the longest branch name that prefixes the
 * splat wins. Before the branch list is known, the first segment is used as a best guess.
 */
export function splitRef(splat: string, branches: string[] | undefined, fallbackBranch = 'main'): { branch: string; path: string } {
  const clean = splat.replace(/^\/+|\/+$/g, '');
  if (!clean) return { branch: fallbackBranch, path: '' };

  const match = [...(branches ?? [])]
    .sort((a, b) => b.length - a.length)
    .find((b) => clean === b || clean.startsWith(`${b}/`));
  if (match) return { branch: match, path: clean.slice(match.length + 1) };

  const [first, ...rest] = clean.split('/');
  return { branch: first, path: rest.join('/') };
}

/** Every name a URL can point at: branches first, then tags. */
export function refNames(repo?: { branches?: string[]; tags?: { name: string }[] }): string[] | undefined {
  if (!repo) return undefined;
  return [...(repo.branches ?? []), ...(repo.tags ?? []).map((t) => t.name)];
}

/** True when `ref` names a tag rather than a branch (a branch wins if both share a name). */
export function isTagRef(repo: { branches?: string[]; tags?: { name: string }[] } | undefined, ref: string): boolean {
  return !!repo && !(repo.branches ?? []).includes(ref) && (repo.tags ?? []).some((t) => t.name === ref);
}

/** Build a tree/blob URL; path segments are encoded, slashes kept. */
export function refUrl(owner: string, repo: string, kind: 'tree' | 'blob', branch: string, path = ''): string {
  const enc = (s: string) => s.split('/').map(encodeURIComponent).join('/');
  return `/${owner}/${repo}/${kind}/${enc(branch)}${path ? `/${enc(path)}` : ''}`;
}
