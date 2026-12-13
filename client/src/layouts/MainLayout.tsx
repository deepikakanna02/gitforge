import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from '@components/layout/Navbar';
import Footer from '@components/layout/Footer';
import VerifyEmailBanner from '@components/layout/VerifyEmailBanner';
import DemoBanner from '@components/layout/DemoBanner';
import { useAuthStore } from '@store/authStore';
import { cn } from '@utils/index';

const MainLayout: React.FC = () => {
  const { pathname } = useLocation();
  const { isAuthenticated, status } = useAuthStore();
  // The signed-out home page is a stage: black with green light, in every theme.
  // Navbar, search and footer take the stage tokens too, so nothing reads as a separate strip.
  const onStage = pathname === '/' && !isAuthenticated && status !== 'restoring';

  return (
    <div className={cn('min-h-dvh flex flex-col bg-canvas text-fg', onStage && 'dark stage')} data-stage={onStage || undefined}>
      <Navbar />
      <VerifyEmailBanner />
      <DemoBanner />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default MainLayout;
