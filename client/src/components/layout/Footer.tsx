import React from 'react';
import { Link } from 'react-router-dom';
import { LogoMark } from '@components/brand/Logo';

const Footer: React.FC = () => (
  <footer className="mt-auto border-t border-border">
    <div className="page-container py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-fg-muted">
      <div className="flex items-center gap-2">
        <LogoMark className="w-5 h-5" />
        <span>© {new Date().getFullYear()} GitForge</span>
      </div>
      <nav aria-label="Footer" className="flex items-center gap-5">
        <Link to="/explore" className="text-fg-muted hover:text-fg">Explore</Link>
        <Link to="/search" className="text-fg-muted hover:text-fg">Search</Link>
        <span>Press <kbd>/</kbd> to search</span>
      </nav>
    </div>
  </footer>
);

export default Footer;
