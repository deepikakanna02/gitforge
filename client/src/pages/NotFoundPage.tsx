import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Home, Search } from 'lucide-react';

const floatingParticles = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  x: Math.random() * 100,
  y: Math.random() * 100,
  size: Math.random() * 6 + 2,
  duration: Math.random() * 4 + 3,
  delay: Math.random() * 2,
}));

const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-[calc(100vh-200px)] flex items-center justify-center relative overflow-hidden">
      {/* Floating particles */}
      {floatingParticles.map((p) => (
        <motion.div
          key={p.id}
          className="absolute rounded-full bg-accent-muted"
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.size, height: p.size }}
          animate={{ y: [0, -30, 0], opacity: [0.3, 0.7, 0.3] }}
          transition={{ duration: p.duration, delay: p.delay, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}

      {/* Background gradient */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-accent-muted blur-3xl opacity-10" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-done-muted blur-3xl opacity-10" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="text-center z-10 px-4"
      >
        {/* 404 */}
        <motion.h1
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className="text-[10rem] font-black leading-none text-gradient mb-4 select-none"
        >
          404
        </motion.h1>

        {/* Illustration */}
        <div className="w-32 h-32 mx-auto mb-6 relative">
          <svg viewBox="0 0 100 100" className="w-full h-full">
            <circle cx="50" cy="50" r="40" fill="none" stroke="#30363d" strokeWidth="3" />
            <circle cx="50" cy="50" r="30" fill="none" stroke="#21262d" strokeWidth="2" strokeDasharray="5 5" />
            <text x="50" y="57" textAnchor="middle" fontSize="24" fill="#58a6ff">⬡</text>
            <motion.circle
              cx="50" cy="10" r="5" fill="#58a6ff"
              animate={{ rotate: 360 }}
              style={{ originX: '50px', originY: '50px' }}
              transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
            />
          </svg>
        </div>

        <h2 className="text-2xl font-bold text-fg-DEFAULT mb-3">
          Looks like this page got lost in the codebase
        </h2>
        <p className="text-fg-muted max-w-md mx-auto mb-8">
          The page you're looking for doesn't exist or has been moved. Maybe it was refactored out?
        </p>

        <div className="flex items-center justify-center gap-4 flex-wrap">
          <Link to="/" className="btn-primary btn px-6 py-2 flex items-center gap-2">
            <Home className="w-4 h-4" /> Go home
          </Link>
          <Link to="/explore" className="btn-secondary btn px-6 py-2 flex items-center gap-2">
            <Search className="w-4 h-4" /> Explore
          </Link>
        </div>
      </motion.div>
    </div>
  );
};

export default NotFoundPage;
