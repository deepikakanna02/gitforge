import React from 'react';
import { Link, useLocation } from 'react-router-dom';

/** A branch that leads nowhere: the rail stops at an open node. */
const NotFoundPage: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <div className="page-container py-24 flex flex-col items-center text-center">
      <svg width="140" height="64" viewBox="0 0 140 64" aria-hidden className="mb-8">
        <path d="M10 50 H60 C80 50 80 14 100 14 H118" className="fill-none stroke-fg-subtle" strokeWidth="2" strokeLinecap="round" />
        <circle cx="10" cy="50" r="5" strokeWidth="2" className="fill-canvas stroke-fg-subtle" />
        <circle cx="60" cy="50" r="5" strokeWidth="2" className="fill-canvas stroke-fg-subtle" />
        <circle cx="124" cy="14" r="6" strokeWidth="2" strokeDasharray="3 3" className="fill-none stroke-accent-fg" />
      </svg>
      <p className="font-mono text-sm text-fg-muted mb-2">404</p>
      <h1 className="page-title mb-4 max-w-[18ch] mx-auto">This path doesn't lead anywhere</h1>
      <p className="text-fg-muted max-w-[44ch] mb-8">
        Nothing lives at <code className="break-all">{pathname}</code>. It may have been renamed or deleted, or it's private.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn-primary">Go home</Link>
        <Link to="/explore" className="btn-secondary">Explore projects</Link>
      </div>
    </div>
  );
};

export default NotFoundPage;
