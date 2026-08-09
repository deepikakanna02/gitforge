import React from 'react';
import { Link } from 'react-router-dom';
import { Github, Heart } from 'lucide-react';

const Footer: React.FC = () => {
  const links = [
    { label: 'Explore', href: '/explore' },
    { label: 'Trending', href: '/explore?type=trending' },
    { label: 'About', href: '#' },
    { label: 'Privacy', href: '#' },
    { label: 'Terms', href: '#' },
    { label: 'API', href: '#' },
  ];

  return (
    <footer className="border-t border-border-DEFAULT bg-canvas-subtle mt-auto">
      <div className="page-container py-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-gradient-to-br from-accent-emphasis to-done-emphasis flex items-center justify-center text-white text-xs font-bold">
              ⬡
            </div>
            <span className="text-sm text-fg-subtle">
              © {new Date().getFullYear()} GitForge, Inc.
            </span>
          </div>

          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            {links.map((link) => (
              <Link
                key={link.label}
                to={link.href}
                className="text-xs text-fg-subtle hover:text-fg-muted no-underline transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1 text-xs text-fg-subtle">
            <span>Made with</span>
            <Heart className="w-3 h-3 text-danger-fg fill-danger-fg" />
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
