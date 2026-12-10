import React from 'react';
import { useParams } from 'react-router-dom';
import { reposApi } from '@services/api';
import { ActivityPage } from '@/types';
import ActivityFeed from '@components/activity/ActivityFeed';

const RepoActivityPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  return (
    <div className="page-container py-6 max-w-3xl">
      <h1 className="page-title mb-2">Activity</h1>
      <p className="text-sm text-fg-muted mb-8">Pushes, branches, issues and pull requests in this repository, newest first.</p>
      <ActivityFeed
        queryKey={['activity', 'repo', owner, repo]}
        fetchPage={(page) => reposApi.getActivity(owner!, repo!, page).then((r) => r.data.data as ActivityPage)}
        showRepo={false}
        emptyDescription="Things people do here from now on will be listed on this page."
      />
    </div>
  );
};

export default RepoActivityPage;
