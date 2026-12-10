import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocket } from '@contexts/SocketContext';

/**
 * Join a repository's live room and keep cached data fresh when issues, pull requests or
 * code change. The server only lets sockets with read access join.
 */
export function useRepoEvents(owner?: string, repo?: string, repoId?: string) {
  const { socket, isConnected } = useSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket || !isConnected || !repoId || !owner || !repo) return;

    socket.emit('repository:join', repoId);
    const invalidate = (...keys: unknown[][]) => keys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));

    const onIssue = (e: { number?: number }) =>
      invalidate(['issues', owner, repo], ['issue', owner, repo, String(e?.number ?? '')], ['issue-count', owner, repo], ['repo', owner, repo]);
    const onPull = (e: { number?: number }) =>
      invalidate(['pulls', owner, repo], ['pr', owner, repo, String(e?.number ?? '')], ['pr-count', owner, repo]);
    const onPush = () => invalidate(['repo', owner, repo], ['repo-files', owner, repo], ['repo-readme', owner, repo], ['repo-file', owner, repo], ['commits', owner, repo]);

    const handlers: [string, (e: { number?: number }) => void][] = [
      ['issue:created', onIssue],
      ['issue:updated', onIssue],
      ['issue:comment', onIssue],
      ['pr:created', onPull],
      ['pr:updated', onPull],
      ['pr:merged', (e: { number?: number }) => { onPull(e); onPush(); }],
      ['pr:review', onPull],
      ['pr:comment', onPull],
      ['repo:push', onPush],
    ];
    handlers.forEach(([event, fn]) => socket.on(event, fn));

    return () => {
      handlers.forEach(([event, fn]) => socket.off(event, fn));
      socket.emit('repository:leave', repoId);
    };
  }, [socket, isConnected, repoId, owner, repo, queryClient]);
}
