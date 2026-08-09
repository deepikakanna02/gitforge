import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import { motion } from 'framer-motion';

const AuthLayout: React.FC = () => {
  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-4">
      {/* Background gradient effect */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 rounded-full bg-accent-muted blur-3xl opacity-20" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 rounded-full bg-done-muted blur-3xl opacity-20" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-sm"
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 no-underline">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-accent-emphasis to-done-emphasis flex items-center justify-center text-white text-2xl font-bold shadow-glow">
              ⬡
            </div>
            <span className="text-2xl font-bold text-fg-DEFAULT tracking-tight">GitForge</span>
          </Link>
        </div>

        {/* Auth form card */}
        <div className="bg-canvas-subtle border border-border-DEFAULT rounded-xl p-8 shadow-overlay">
          <Outlet />
        </div>

        {/* Footer links */}
        <div className="mt-6 text-center text-xs text-fg-subtle">
          <span>© {new Date().getFullYear()} GitForge</span>
          <span className="mx-2">·</span>
          <Link to="/explore" className="hover:text-fg-muted">Explore</Link>
          <span className="mx-2">·</span>
          <a href="#" className="hover:text-fg-muted">Privacy</a>
          <span className="mx-2">·</span>
          <a href="#" className="hover:text-fg-muted">Terms</a>
        </div>
      </motion.div>
    </div>
  );
};

export default AuthLayout;
